import type { ApolloClient } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { TransactionOwnershipProbeDocument } from '@app/graphql/generated';
import { markNetworkFailure } from '@app/graphql/transport-error';
import {
  OWNERSHIP_PROBE_TX_COUNT,
  ProbeNetworkError,
  probeAccountForTransaction,
  useResolveTransactionAccount,
} from '@app/hooks/use-resolve-transaction-account';

import { DefaultAccountId } from '@app/types/wallet';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockSaveToken = jest.fn();
const mockSetActiveAccountId = jest.fn();
const mockProbeOwnership = jest.fn();
const mockProbeWallet = jest.fn();
const mockGetSessionProfiles = jest.fn();
const mockToastShow = jest.fn();
const mockRecordError = jest.fn();
const mockCrashlyticsLog = jest.fn();

/** A new object each time: the hook tells a rebuilt Apollo client by its identity. */
const createClient = () =>
  ({
    query: ({ query, ...options }: { query: unknown }) =>
      query === TransactionOwnershipProbeDocument
        ? mockProbeOwnership(options)
        : mockProbeWallet(options),
  }) as unknown as ApolloClient;

let mockClient: ApolloClient;
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => mockClient,
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

let mockActiveToken = 'token-active';
jest.mock('@app/hooks/use-app-config', () => {
  // Stable saveToken identity: it sits in the resolver's effect deps, so a
  // fresh function per render would cancel in-flight resolutions.
  const saveToken = (...args: unknown[]) => mockSaveToken(...args);
  return {
    useAppConfig: () => ({ saveToken, appConfig: { token: mockActiveToken } }),
  };
});

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ setActiveAccountId: mockSetActiveAccountId }),
}));

jest.mock('@app/i18n/i18n-react', () => {
  const i18nResult = { LL: {} };
  return { useI18nContext: () => i18nResult };
});

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getSessionProfiles: (...args: unknown[]) => mockGetSessionProfiles(...args),
  },
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockRecordError(...args),
    log: (...args: unknown[]) => mockCrashlyticsLog(...args),
  })),
);

const TXID = 'tx-target';

type ProbeOptions = {
  context: { headers?: { authorization: string } };
  variables: { walletId?: string; txId?: string; first?: number };
  fetchPolicy: string;
};

const tokenOf = (options: ProbeOptions): string | undefined =>
  options.context.headers?.authorization.replace('Bearer ', '');

const ownershipResult = ({
  txIds = [],
  pendingIds = [],
  walletIds = ['w-btc', 'w-usd'],
}: {
  txIds?: string[];
  pendingIds?: string[];
  walletIds?: string[];
}) => ({
  data: {
    me: {
      defaultAccount: {
        wallets: walletIds.map((id) => ({ id })),
        pendingIncomingTransactions: pendingIds.map((id) => ({ id })),
        transactions: { edges: txIds.map((id) => ({ node: { id } })) },
      },
    },
  },
});

const walletHit = {
  data: {
    me: { defaultAccount: { walletById: { transactionById: { id: TXID } } } },
  },
};

const walletMiss = {
  data: undefined,
  error: new CombinedGraphQLErrors({ errors: [{ message: 'not found' }] }),
};

const fetchFailed = new Error('fetch failed');
markNetworkFailure(fetchFailed);
const networkFailure = { data: undefined, error: fetchFailed };

const profileA = {
  token: 'token-active',
  userId: 'user-a',
  accountId: 'acct-a',
  identifier: 'alice',
  hasUsername: true,
  lnAddressHostname: 'blink.sv',
  selected: true,
};
const profileB = {
  token: 'token-b',
  userId: 'user-b',
  accountId: 'acct-b',
  identifier: 'bob',
  hasUsername: true,
  lnAddressHostname: 'blink.sv',
  selected: false,
};
const profileC = {
  token: 'token-c',
  userId: 'user-c',
  accountId: 'acct-c',
  identifier: '+4670000000',
  hasUsername: false,
  lnAddressHostname: 'blink.sv',
  selected: false,
};

/** Routes ownership probes by the Bearer token: active probes carry no token. */
const setOwnershipByToken = (
  resultsByToken: Record<string, ReturnType<typeof ownershipResult> | typeof networkFailure>,
  activeResult?: ReturnType<typeof ownershipResult> | typeof networkFailure,
) => {
  mockProbeOwnership.mockImplementation((options: ProbeOptions) => {
    const token = tokenOf(options);
    if (!token) return Promise.resolve(activeResult ?? ownershipResult({}));
    return Promise.resolve(resultsByToken[token] ?? ownershipResult({}));
  });
};

const renderResolver = async (
  overrides: Partial<{ txid: string; hasTx: boolean; recipientUserId?: string }> = {},
) =>
  renderHook(
    (props: { txid: string; hasTx: boolean; recipientUserId?: string }) =>
      useResolveTransactionAccount(props),
    { initialProps: { txid: TXID, hasTx: false, ...overrides } },
  );

describe('useResolveTransactionAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClient = createClient();
    mockIsAuthed = true;
    mockActiveToken = 'token-active';
    mockSaveToken.mockResolvedValue(undefined);
    mockGetSessionProfiles.mockResolvedValue([profileA, profileB, profileC]);
    mockProbeWallet.mockResolvedValue(walletMiss);
  });

  it('settles to resolved without probing when the transaction is already available', async () => {
    const { result } = await renderResolver({ hasTx: true });

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockProbeOwnership).not.toHaveBeenCalled();
    expect(mockProbeWallet).not.toHaveBeenCalled();
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it('resolves without switching when the active account owns the tx (list probe + wallet materialization)', async () => {
    setOwnershipByToken({}, ownershipResult({ txIds: [TXID] }));
    mockProbeWallet.mockResolvedValue(walletHit);

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockSetActiveAccountId).not.toHaveBeenCalled();

    // Materialization runs against the active account: cache-writing, no Bearer override
    const walletCall = mockProbeWallet.mock.calls[0][0];
    expect(walletCall.fetchPolicy).toBe('network-only');
    expect(walletCall.context.headers).toBeUndefined();
  });

  it('resolves via the per-wallet probe when the tx is older than the list window', async () => {
    setOwnershipByToken({}, ownershipResult({ txIds: ['tx-other'] }));
    mockProbeWallet.mockImplementation((options: ProbeOptions) =>
      Promise.resolve(options.variables.walletId === 'w-usd' ? walletHit : walletMiss),
    );

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockProbeWallet).toHaveBeenCalledTimes(2);
  });

  it('switches to the saved profile that owns the tx and shows a toast', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('switching'));
    // The toast is the last step of the switch, after the token persisted.
    await waitFor(() => expect(mockToastShow).toHaveBeenCalledTimes(1));
    expect(mockSaveToken).toHaveBeenCalledWith('token-b');
    expect(mockSetActiveAccountId).toHaveBeenCalledWith(DefaultAccountId.Custodial);

    const toastArgs = mockToastShow.mock.calls[0][0];
    expect(toastArgs.type).toBe('success');
    const message = toastArgs.message({
      TransactionDetailScreen: {
        switchedForPayment: ({ identifier }: { identifier: string }) => `Switched to ${identifier}`,
      },
    });
    expect(message).toBe('Switched to bob@blink.sv');
  });

  it('resolves under the rebuilt client after a switch without switching again', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result, rerender } = await renderResolver();
    await waitFor(() => expect(result.current.status).toBe('switching'));
    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());

    // The token change rebuilds the Apollo client; now the tx is in the active account
    setOwnershipByToken({}, ownershipResult({ txIds: [TXID] }));
    mockProbeWallet.mockResolvedValue(walletHit);
    mockSaveToken.mockClear();
    mockActiveToken = 'token-b';
    mockClient = createClient();
    await rerender({ txid: TXID, hasTx: false });

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it('waits out renders between the token update and the client rebuild', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result, rerender } = await renderResolver();
    await waitFor(() => expect(result.current.status).toBe('switching'));
    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
    const probesBeforeRebuild = mockProbeOwnership.mock.calls.length;

    // saveToken landed: the token context updates one render before the Apollo
    // client rebuild. This pass must not probe through the stale client (it is
    // still authenticated as the old account).
    mockActiveToken = 'token-b';
    await rerender({ txid: TXID, hasTx: false });

    expect(mockProbeOwnership.mock.calls).toHaveLength(probesBeforeRebuild);
    expect(result.current.status).toBe('switching');

    // The rebuilt client arrives; the tx is now in the active account.
    setOwnershipByToken({}, ownershipResult({ txIds: [TXID] }));
    mockProbeWallet.mockResolvedValue(walletHit);
    mockClient = createClient();
    await rerender({ txid: TXID, hasTx: false });

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockSaveToken).toHaveBeenCalledTimes(1);
  });

  it('reports probeFailed without a toast when persisting the switch fails', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });
    mockSaveToken.mockRejectedValue(new Error('keystore write failed'));

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('reports notFound when no account on the device owns the tx', async () => {
    setOwnershipByToken({});

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('never switches when the active-account probe fails', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) }, networkFailure);

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('reports probeFailed instead of notFound when a foreign probe fails without any hit', async () => {
    setOwnershipByToken({ 'token-b': networkFailure });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it('probes only the hinted profile when recipientUserId matches', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result } = await renderResolver({ recipientUserId: 'user-b' });

    await waitFor(() => expect(result.current.status).toBe('switching'));
    const probedTokens = mockProbeOwnership.mock.calls.map((call) => tokenOf(call[0]));
    expect(probedTokens).toContain('token-b');
    expect(probedTokens).not.toContain('token-c');
  });

  it('skips the active-account probe when a self-custodial account is active', async () => {
    mockIsAuthed = false;
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('switching'));
    const bearerlessCalls = mockProbeOwnership.mock.calls.filter(
      (call) => tokenOf(call[0]) === undefined,
    );
    expect(bearerlessCalls).toHaveLength(0);
  });

  it('sends Bearer overrides and no-cache on foreign probes only', async () => {
    setOwnershipByToken({}, ownershipResult({ txIds: ['tx-other'] }));

    const { result } = await renderResolver();
    await waitFor(() => expect(result.current.status).toBe('notFound'));

    for (const [options] of mockProbeOwnership.mock.calls) {
      expect(options.fetchPolicy).toBe('no-cache');
    }
    const foreignCalls = mockProbeOwnership.mock.calls.filter((call) => tokenOf(call[0]));
    expect(foreignCalls.length).toBeGreaterThan(0);
    for (const [options] of foreignCalls) {
      expect(options.context.headers?.authorization).toMatch(/^Bearer token-/);
    }
  });

  it('finds the tx among pending incoming transactions', async () => {
    setOwnershipByToken({}, ownershipResult({ pendingIds: [TXID] }));
    mockProbeWallet.mockResolvedValue(walletHit);

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('resolved'));
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it('reports probeFailed when an active wallet probe hits a transport error', async () => {
    setOwnershipByToken(
      { 'token-b': ownershipResult({ txIds: [TXID] }) },
      ownershipResult({ txIds: ['tx-other'] }),
    );
    mockProbeWallet.mockResolvedValue(networkFailure);

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('retry re-runs probing after a failure', async () => {
    setOwnershipByToken({}, networkFailure);

    const { result } = await renderResolver();
    await waitFor(() => expect(result.current.status).toBe('probeFailed'));

    setOwnershipByToken({}, ownershipResult({ txIds: [TXID] }));
    mockProbeWallet.mockResolvedValue(walletHit);
    await act(() => result.current.retry());

    await waitFor(() => expect(result.current.status).toBe('resolved'));
  });

  it('fails instead of switching again when the tx is gone after the switch', async () => {
    setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });

    const { result, rerender } = await renderResolver();
    await waitFor(() => expect(result.current.status).toBe('switching'));
    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
    expect(mockSaveToken).toHaveBeenCalledTimes(1);

    // Rebuilt client, but the newly-active account no longer reports the tx
    // while the (now inactive) profile B still would — must not switch again.
    mockActiveToken = 'token-b';
    mockClient = createClient();
    await rerender({ txid: TXID, hasTx: false });

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockSaveToken).toHaveBeenCalledTimes(1);
  });

  it('treats a keystore read failure as having no saved profiles', async () => {
    mockGetSessionProfiles.mockRejectedValue(new Error('keystore unavailable'));

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('reports notFound without foreign probes when only the active profile is saved', async () => {
    mockGetSessionProfiles.mockResolvedValue([profileA]);
    setOwnershipByToken({});

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    // Only the bearer-less active-account probe ran
    expect(mockProbeOwnership).toHaveBeenCalledTimes(1);
    expect(tokenOf(mockProbeOwnership.mock.calls[0][0])).toBeUndefined();
  });

  it('toasts the raw identifier for a profile without a username', async () => {
    setOwnershipByToken({ 'token-c': ownershipResult({ txIds: [TXID] }) });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('switching'));
    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
    const message = mockToastShow.mock.calls[0][0].message({
      TransactionDetailScreen: {
        switchedForPayment: ({ identifier }: { identifier: string }) => identifier,
      },
    });
    expect(message).toBe('+4670000000');
  });

  it('treats an empty ownership payload without an error as a probe failure', async () => {
    mockProbeOwnership.mockResolvedValue({ data: undefined });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'ownership probe returned no account' }),
    );
  });

  it('handles an account payload without a transaction list', async () => {
    mockProbeOwnership.mockResolvedValue({
      data: {
        me: {
          defaultAccount: {
            wallets: [{ id: 'w-btc' }],
            pendingIncomingTransactions: [],
            transactions: null,
          },
        },
      },
    });
    mockGetSessionProfiles.mockResolvedValue([profileA]);

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('notFound'));
  });

  it('never switches when two profiles both claim the tx', async () => {
    setOwnershipByToken({
      'token-b': ownershipResult({ txIds: [TXID] }),
      'token-c': ownershipResult({ txIds: [TXID] }),
    });

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
    expect(mockSaveToken).not.toHaveBeenCalled();
    expect(mockToastShow).not.toHaveBeenCalled();
  });

  /** Results landing after unmount (or after the effect re-ran) must be dropped
   *  on the floor: no state updates, no switches, no error records. */
  describe('mid-flight cancellation', () => {
    const deferred = <T>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    const flush = async () => act(async () => {});

    it('drops an active-account result that lands after unmount', async () => {
      const gate = deferred<ReturnType<typeof ownershipResult>>();
      mockProbeOwnership.mockReturnValue(gate.promise);

      const { unmount } = await renderResolver();
      await waitFor(() => expect(mockProbeOwnership).toHaveBeenCalled());
      await unmount();

      gate.resolve(ownershipResult({ txIds: ['tx-other'] }));
      await flush();

      // Without the guard the run would go on to scan the saved profiles.
      expect(mockGetSessionProfiles).not.toHaveBeenCalled();
    });

    it('drops an active-account failure that lands after unmount', async () => {
      const gate = deferred<never>();
      mockProbeOwnership.mockReturnValue(gate.promise);

      const { unmount } = await renderResolver();
      await waitFor(() => expect(mockProbeOwnership).toHaveBeenCalled());
      await unmount();

      gate.reject(new Error('late transport failure'));
      await flush();

      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('drops a keystore read that lands after unmount', async () => {
      setOwnershipByToken({});
      const gate = deferred<ProfileProps[]>();
      mockGetSessionProfiles.mockReturnValue(gate.promise);

      const { unmount } = await renderResolver();
      await waitFor(() => expect(mockGetSessionProfiles).toHaveBeenCalled());
      await unmount();

      gate.resolve([profileA, profileB]);
      await flush();

      // Without the guard the run would go on to probe profile B.
      const foreignCalls = mockProbeOwnership.mock.calls.filter((call) => tokenOf(call[0]));
      expect(foreignCalls).toHaveLength(0);
    });

    it('drops a foreign hit that lands after unmount', async () => {
      const gate = deferred<ReturnType<typeof ownershipResult>>();
      mockProbeOwnership.mockImplementation((options: ProbeOptions) => {
        const token = tokenOf(options);
        if (token === 'token-b') return gate.promise;
        return Promise.resolve(ownershipResult({}));
      });

      const { unmount } = await renderResolver();
      await waitFor(() =>
        expect(mockProbeOwnership.mock.calls.some((call) => tokenOf(call[0]) === 'token-b')).toBe(
          true,
        ),
      );
      await unmount();

      gate.resolve(ownershipResult({ txIds: [TXID] }));
      await flush();

      expect(mockSaveToken).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('drops a switch-persist failure that lands after unmount', async () => {
      setOwnershipByToken({ 'token-b': ownershipResult({ txIds: [TXID] }) });
      const gate = deferred<never>();
      mockSaveToken.mockReturnValue(gate.promise);

      const { unmount } = await renderResolver();
      await waitFor(() => expect(mockSaveToken).toHaveBeenCalledWith('token-b'));
      await unmount();

      gate.reject(new Error('late keystore write failure'));
      await flush();

      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockSetActiveAccountId).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });
  });
});

describe('useResolveTransactionAccount non-Error failures', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClient = createClient();
    mockIsAuthed = true;
    mockActiveToken = 'token-active';
    mockProbeWallet.mockResolvedValue(walletMiss);
    setOwnershipByToken({});
  });

  it('does not record a keystore failure that is not an Error, and reports notFound', async () => {
    mockGetSessionProfiles.mockRejectedValue('keystore said no');

    const { result } = await renderResolver();

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    expect(mockRecordError).not.toHaveBeenCalled();
  });
});

describe('probeAccountForTransaction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asks the ownership probe for the most recent 30 transactions', async () => {
    mockProbeOwnership.mockResolvedValue(ownershipResult({ txIds: [TXID] }));

    const outcome = await probeAccountForTransaction({
      client: createClient(),
      txid: TXID,
      token: 'token-b',
    });

    expect(OWNERSHIP_PROBE_TX_COUNT).toBe(30);
    expect(outcome).toEqual({ found: true });
    expect(mockProbeOwnership).toHaveBeenCalledWith({
      variables: { first: 30 },
      fetchPolicy: 'no-cache',
      errorPolicy: 'all',
      context: {
        headers: { authorization: 'Bearer token-b' },
        queryDeduplication: false,
      },
    });
    // A foreign list hit is enough; no wallet probe is needed.
    expect(mockProbeWallet).not.toHaveBeenCalled();
  });

  it('throws a ProbeNetworkError carrying the ownership error message', async () => {
    mockProbeOwnership.mockResolvedValue(networkFailure);

    const failure = probeAccountForTransaction({ client: createClient(), txid: TXID });

    await expect(failure).rejects.toBeInstanceOf(ProbeNetworkError);
    await expect(failure).rejects.toMatchObject({
      name: 'ProbeNetworkError',
      message: 'fetch failed',
    });
  });
});
