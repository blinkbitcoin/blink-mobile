import { ApolloClient, ApolloLink, type FetchResult, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { createNetworkFailureLink } from '@app/graphql/transport-error';
import { useResolveTransactionAccount } from '@app/hooks/use-resolve-transaction-account';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Observable } from 'rxjs';

// Real Apollo Client and cache: only the server behind the link is scripted, since what is
// under test is which account each request asks about and whose data answers it.

const mockSaveToken = jest.fn();
const mockGetSessionProfiles = jest.fn();

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => true,
}));

jest.mock('@app/hooks/use-app-config', () => {
  const saveToken = (...args: unknown[]) => mockSaveToken(...args);
  return { useAppConfig: () => ({ saveToken, appConfig: { token: 'active' } }) };
});

jest.mock('@app/hooks/use-account-registry', () => {
  const setActiveAccountId = jest.fn();
  return { useAccountRegistry: () => ({ setActiveAccountId }) };
});

jest.mock('@app/i18n/i18n-react', () => {
  const i18nResult = { LL: {} };
  return { useI18nContext: () => i18nResult };
});

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: { getSessionProfiles: () => mockGetSessionProfiles() },
}));

jest.mock('@app/utils/toast', () => ({ toastShow: jest.fn() }));

jest.mock('@app/utils/error-reporting', () => ({ recordAppError: jest.fn() }));

const TXID = 'tx-target';

const accountOf = (token: string, txIds: string[]): FetchResult => ({
  data: {
    me: {
      __typename: 'User',
      id: `user-${token}`,
      defaultAccount: {
        __typename: 'ConsumerAccount',
        id: `account-${token}`,
        wallets: [{ __typename: 'BTCWallet', id: `wallet-${token}` }],
        pendingIncomingTransactions: [],
        transactions: {
          __typename: 'TransactionConnection',
          edges: txIds.map((id) => ({
            __typename: 'TransactionEdge',
            node: { __typename: 'Transaction', id },
          })),
        },
      },
    },
  },
});

const notInWallet: FetchResult = { data: null, errors: [{ message: 'not found' }] };

type Server = {
  txIdsByToken?: Record<string, string[]>;
  isWalletLookupOffline?: boolean;
  /** How long every answer takes. */
  answerMs?: number;
  /** The accounts whose requests get no answer at all. Read on each request. */
  silentTokens?: string[];
};

const renderResolver = async (
  savedTokens: string[],
  { txIdsByToken = {}, isWalletLookupOffline = false, answerMs = 0, silentTokens = [] }: Server,
) => {
  mockGetSessionProfiles.mockResolvedValue(savedTokens.map((token) => ({ token })));

  const server = new ApolloLink(
    (operation) =>
      new Observable<FetchResult>((observer) => {
        const authorization: string = operation.getContext().headers?.authorization ?? '';
        const token = authorization.replace('Bearer ', '') || 'active';
        const isWalletLookup = operation.operationName === 'transactionByIdForWallet';
        if (silentTokens.includes(token)) return;
        const answer = () => {
          if (isWalletLookup && isWalletLookupOffline) {
            observer.error(new TypeError('Network request failed'));
            return;
          }
          observer.next(isWalletLookup ? notInWallet : accountOf(token, txIdsByToken[token] ?? []));
          observer.complete();
        };
        if (answerMs > 0) setTimeout(answer, answerMs);
        else queueMicrotask(answer);
      }),
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([createNetworkFailureLink(), server]),
  });

  return renderHook(() => useResolveTransactionAccount({ txid: TXID, hasTx: false }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <ApolloProvider client={client}>{children}</ApolloProvider>
    ),
  });
};

describe('useResolveTransactionAccount (integration: real Apollo Client)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveToken.mockResolvedValue(undefined);
  });

  it('switches to the other saved account that owns the payment', async () => {
    await renderResolver(['active', 'second'], { txIdsByToken: { second: [TXID] } });

    await waitFor(() => expect(mockSaveToken).toHaveBeenCalledWith('second'));
  });

  it('tells several saved accounts apart when they are asked at once', async () => {
    await renderResolver(['active', 'second', 'third'], { txIdsByToken: { third: [TXID] } });

    await waitFor(() => expect(mockSaveToken).toHaveBeenCalledWith('third'));
  });

  it('reports a connection lost during the wallet lookup as a failed check, not as not found', async () => {
    const { result } = await renderResolver(['active'], { isWalletLookupOffline: true });

    await waitFor(() => expect(result.current.status).toBe('probeFailed'));
  });

  it('reports not found when every saved account answered without the payment', async () => {
    const { result } = await renderResolver(['active', 'second'], {});

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  describe('when answers are slow or never come', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const wait = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    it('still switches when every answer takes 7 seconds', async () => {
      await renderResolver(['active', 'second'], {
        txIdsByToken: { second: [TXID] },
        answerMs: 7000,
      });
      await wait(30_000);

      expect(mockSaveToken).toHaveBeenCalledWith('second');
    });

    it.each(['active', 'second'])(
      'reports a failed check when the server never answers for the %s account, and Try Again recovers',
      async (silentToken) => {
        const silentTokens = [silentToken];
        const { result } = await renderResolver(['active', 'second'], {
          txIdsByToken: { second: [TXID] },
          answerMs: 10,
          silentTokens,
        });
        await wait(14_000);
        expect(result.current.status).toBe('resolving');

        await wait(2000);
        expect(result.current.status).toBe('probeFailed');
        expect(mockSaveToken).not.toHaveBeenCalled();

        silentTokens.length = 0;
        await act(async () => result.current.retry());
        await wait(1000);
        expect(mockSaveToken).toHaveBeenCalledWith('second');
      },
    );

    it('does not switch accounts after the screen is closed while it waits', async () => {
      const { result, unmount } = await renderResolver(['active', 'second'], {
        txIdsByToken: { second: [TXID] },
        answerMs: 7000,
      });
      // The active account has answered by now; the other one has been asked.
      await wait(15_000);
      expect(result.current.status).toBe('resolving');

      await unmount();
      await wait(60_000);

      expect(mockSaveToken).not.toHaveBeenCalled();
    });
  });
});
