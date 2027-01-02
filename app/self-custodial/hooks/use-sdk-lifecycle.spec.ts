import { useSdkLifecycle } from '@app/self-custodial/hooks/use-sdk-lifecycle';
import { onNewDeposits } from '@app/self-custodial/providers/new-deposits';
import {
  emitSucceededPayment,
  onSucceededPayment,
} from '@app/self-custodial/providers/succeeded-payments';
import { ActiveWalletStatus } from '@app/types/wallet';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  Network: { Mainnet: 0, Regtest: 1 },
  // eslint-disable-next-line camelcase
  SdkEvent_Tags: {
    Synced: 'Synced',
    PaymentSucceeded: 'PaymentSucceeded',
    PaymentPending: 'PaymentPending',
    ClaimedDeposits: 'ClaimedDeposits',
    UnclaimedDeposits: 'UnclaimedDeposits',
    PaymentFailed: 'PaymentFailed',
    AutoOptimization: 'AutoOptimization',
    LightningAddressChanged: 'LightningAddressChanged',
    NewDeposits: 'NewDeposits',
  },
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

/** Whether the account's SDK storage directory was there before connect. */
const mockStorageExists = jest.fn();
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: { exists: (...args: unknown[]) => mockStorageExists(...args) },
}));

const mockScopeLostAttemptsTo = jest.fn();
jest.mock('@app/self-custodial/payment-details/lost-attempts', () => {
  const actual = jest.requireActual('@app/self-custodial/payment-details/lost-attempts');
  return {
    ...actual,
    scopeLostAttemptsTo: (...args: Parameters<typeof actual.scopeLostAttemptsTo>) => {
      mockScopeLostAttemptsTo(...args);
      return actual.scopeLostAttemptsTo(...args);
    },
  };
});

const mockReadMnemonicWithStatus = jest.fn();
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readMnemonicWithStatus: (id: string) => mockReadMnemonicWithStatus(id),
  },
}));

const mockInitSdk = jest.fn();
const mockDisconnectSdk = jest.fn();
const mockAddSdkEventListener = jest.fn();
const mockRemoveSdkEventListener = jest.fn();
const mockGetUserSettings = jest.fn();

jest.mock('@app/self-custodial/bridge', () => ({
  initSdk: (...args: unknown[]) => mockInitSdk(...args),
  disconnectSdk: (...args: unknown[]) => mockDisconnectSdk(...args),
  addSdkEventListener: (...args: unknown[]) => mockAddSdkEventListener(...args),
  removeSdkEventListener: (...args: unknown[]) => mockRemoveSdkEventListener(...args),
  getUserSettings: (...args: unknown[]) => mockGetUserSettings(...args),
  SdkStorageRetiredError: class SdkStorageRetiredError extends Error {},
}));

const mockValidateStoredNetwork = jest.fn();
jest.mock('@app/self-custodial/providers/validate-network', () => ({
  validateStoredNetwork: (...args: unknown[]) => mockValidateStoredNetwork(...args),
}));

const mockGetSnapshot = jest.fn();
jest.mock('@app/self-custodial/providers/wallet-snapshot', () => ({
  getSelfCustodialWalletSnapshot: (...args: unknown[]) => mockGetSnapshot(...args),
  loadMoreTransactions: jest
    .fn()
    .mockResolvedValue({ transactions: [], hasMore: false, rawCount: 0 }),
  appendTransactions: jest.fn().mockImplementation((wallets: unknown) => wallets),
  mergeOrderedTransactions: jest
    .fn()
    .mockImplementation((existing: unknown[] = [], incoming: unknown[] = []) => [
      ...existing,
      ...incoming,
    ]),
}));

jest.mock('@app/self-custodial/providers/is-online', () => ({
  OnlineState: { Online: 'online', Offline: 'offline', Unknown: 'unknown' },
  getOnlineState: jest.fn().mockResolvedValue('online'),
  getServiceStatus: jest.fn().mockResolvedValue(0),
  isDegradedStatus: jest.fn().mockReturnValue(false),
  STATUS_TIMEOUT_MS: 5000,
}));

jest.mock('@app/utils/with-timeout', () => ({
  withTimeout: <T>(p: Promise<T>) => p,
}));

jest.mock('@app/self-custodial/logging', () => ({
  logSdkEvent: jest.fn(),
  SdkLogLevel: { Error: 'error' },
}));

jest.mock('@app/self-custodial/config', () => ({
  storageDirFor: (id: string) => `/tmp/${id}`,
  /** Read by `useLnurlServer`, which the lifecycle hook calls for the domain it hands
   *  to `initSdk`. Its value is irrelevant here; its absence is not. */
  resolveLnurlServer: () => ({ serverUrl: 'https://blink.sv', domain: 'blink.sv' }),
}));

let mockDepositClaimLeewayVbyte = 7;
jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    selfCustodialDepositClaimLeewayVbyte: mockDepositClaimLeewayVbyte,
  }),
}));

const mockMeasureObservedPayment = jest.fn();
jest.mock('@app/self-custodial/measurement', () => ({
  measureObservedPayment: (...args: unknown[]) => mockMeasureObservedPayment(...args),
}));

const mockRecordError = jest.fn();
const mockCrashlyticsLog = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockRecordError(...args),
    log: (...args: unknown[]) => mockCrashlyticsLog(...args),
  })),
);

/** Wraps the real backoff hook so a test can fire a scheduled retry on demand
 *  instead of waiting out the real delay. */
const mockScheduledRetries: (() => void)[] = [];
jest.mock('@app/hooks/use-backoff-retry', () => {
  const actual = jest.requireActual('@app/hooks/use-backoff-retry');
  const ReactActual = jest.requireActual('react');
  return {
    useBackoffRetry: (delays: readonly number[]) => {
      const backoff = actual.useBackoffRetry(delays);
      const schedule = ReactActual.useCallback(
        (retry: () => void) => {
          mockScheduledRetries.push(retry);
          backoff.schedule(retry);
        },
        [backoff.schedule],
      );
      return { schedule, reset: backoff.reset };
    },
  };
});

/** The jest preset's AppState mock holds plain jest.fn fields (currentState
 *  included), so tests swap them by assignment and put the original back. */
const overrideAppState = <K extends 'addEventListener' | 'currentState'>(
  key: K,
  value: (typeof AppState)[K],
): (() => void) => {
  const original = AppState[key];
  AppState[key] = value;
  return () => {
    AppState[key] = original;
  };
};

const setCurrentAppState = (state: typeof AppState.currentState) => {
  AppState.currentState = state;
};

const flushAsync = async () =>
  act(async () => {
    await new Promise<void>((r) => {
      setImmediate(r);
    });
  });

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

type SdkEventListener = (event: { tag: string; inner?: unknown }) => Promise<void>;

const captureListener = (): { current: SdkEventListener | null } => {
  const ref: { current: SdkEventListener | null } = { current: null };
  mockAddSdkEventListener.mockImplementation((_sdk: unknown, onEvent: SdkEventListener) => {
    ref.current = onEvent;
    return Promise.resolve('listener-id');
  });
  return ref;
};

const buildSdk = (id: string) => ({ id }) as unknown as object;

const resetMocks = () => {
  jest.clearAllMocks();
  mockScheduledRetries.length = 0;
  mockStorageExists.mockResolvedValue(true);
  mockDepositClaimLeewayVbyte = 7;
  mockReadMnemonicWithStatus.mockResolvedValue({
    status: 'found',
    value: 'word1 word2 word3',
  });
  mockValidateStoredNetwork.mockResolvedValue(true);
  mockGetSnapshot.mockResolvedValue({
    wallets: [],
    allTransactions: [],
    hasMore: false,
    rawTransactionCount: 0,
  });
  mockAddSdkEventListener.mockResolvedValue('listener-id');
  mockRemoveSdkEventListener.mockResolvedValue(undefined);
  mockGetUserSettings.mockResolvedValue({ stableBalanceActiveLabel: undefined });
  mockDisconnectSdk.mockResolvedValue(undefined);
  const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
  isOnline.getOnlineState.mockResolvedValue('online');
  isOnline.getServiceStatus.mockResolvedValue(0);
  isOnline.isDegradedStatus.mockReturnValue(false);
};

describe('useSdkLifecycle', () => {
  beforeEach(resetMocks);

  describe('inactive paths', () => {
    it('stays Unavailable and never calls initSdk when accountId is null', async () => {
      const { result } = await renderHook(() => useSdkLifecycle(null, 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
      });
      expect(mockInitSdk).not.toHaveBeenCalled();
    });

    it('falls to Unavailable when the keystore has no mnemonic for the account', async () => {
      mockReadMnemonicWithStatus.mockResolvedValue({ status: 'absent' });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
      });
      expect(mockInitSdk).not.toHaveBeenCalled();
    });

    /**
     * Unavailable is terminal for an account: it reads as "there is no wallet
     * here". A keystore that could not answer says nothing of the sort. Recovery
     * from here is not automatic — the backoff retry is armed inside
     * refreshWallets and gated on a live SDK, which this path never connected.
     *
     * That null SDK is also the premise PaymentOfflineNotice's retry branches
     * on, so it is asserted here rather than assumed: the notice's own spec
     * mocks the provider, and would keep passing if a stale SDK ever survived
     * this transition and quietly turned the fix into a no-op.
     */
    it('falls to Error with no connected SDK when the keystore cannot answer', async () => {
      mockReadMnemonicWithStatus.mockResolvedValue({
        status: 'failed',
        err: new Error('keystore locked'),
      });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Error);
      });
      expect(result.current.sdk).toBeNull();
      expect(mockInitSdk).not.toHaveBeenCalled();
    });

    it('falls to Error when the stored network does not match the current build', async () => {
      mockValidateStoredNetwork.mockResolvedValue(false);

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Error);
      });
      expect(mockInitSdk).not.toHaveBeenCalled();
    });

    it('falls to Error when initSdk throws', async () => {
      mockInitSdk.mockRejectedValue(new Error('connect failed'));

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Error);
      });
    });

    it('treats a connect refused for a wallet being deleted as expected, not an error', async () => {
      const { SdkStorageRetiredError } = jest.requireMock('@app/self-custodial/bridge');
      mockInitSdk.mockRejectedValue(new SdkStorageRetiredError('/tmp/acct-1'));

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledTimes(1);
      });
      await act(async () => {
        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      });
      expect(result.current.status).not.toBe(ActiveWalletStatus.Error);
      expect(mockRecordError).not.toHaveBeenCalled();
    });
  });

  describe('remote-config leeway changes', () => {
    it('does not reconnect the SDK when only the deposit-claim leeway changes', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();

      const { rerender, result } = await renderHook(
        ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-1' } },
      );

      await waitFor(() => {
        expect(result.current.sdk).not.toBeNull();
      });
      expect(mockInitSdk).toHaveBeenCalledTimes(1);

      mockDepositClaimLeewayVbyte = 9;
      await rerender({ accountId: 'acct-1' });
      await act(async () => {});

      expect(mockInitSdk).toHaveBeenCalledTimes(1);
      expect(mockDisconnectSdk).not.toHaveBeenCalled();
    });
  });

  describe('happy path', () => {
    /** Not by the storage directory, whose absolute path can move with an app update:
     *  the lost attempts are kept across launches under this name. */
    it('scopes the lost attempts to the wallet by network and account', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.sdk).toBe(sdk);
      });
      expect(mockScopeLostAttemptsTo).toHaveBeenCalledWith(`${mockSparkNetwork.Regtest}:acct-1`);
    });

    it('loads the mnemonic, validates the network, initializes the SDK, and reaches Ready after the Synced event', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      const listener = captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.sdk).toBe(sdk);
      });

      expect(mockReadMnemonicWithStatus).toHaveBeenCalledWith('acct-1');
      expect(mockValidateStoredNetwork).toHaveBeenCalledWith('acct-1', mockSparkNetwork.Regtest);
      expect(mockInitSdk).toHaveBeenCalledWith({
        mnemonic: 'word1 word2 word3',
        storageDir: '/tmp/acct-1',
        network: mockSparkNetwork.Regtest,
        leewaySatPerVbyte: 7,
        lnurlDomain: 'blink.sv',
      });
      expect(result.current.connectedAccountId).toBe('acct-1');

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });
      await act(async () => {
        await listener.current?.({ tag: 'Synced' });
      });

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      });
    });

    it('transitions to Ready after the first successful snapshot, even when the Synced event never arrives (regression for #3791)', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      });
    });

    it('surfaces the lastReceivedPaymentId when a PaymentSucceeded event fires', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({
          tag: 'PaymentSucceeded',
          inner: { payment: { id: 'p1' } },
        });
      });

      expect(result.current.lastReceivedPaymentId).toBe('p1');
    });
  });

  describe('account-switch disconnect ordering', () => {
    it('disconnects the previous SDK when the active account changes', async () => {
      const sdkA = buildSdk('sdk-A');
      const sdkB = buildSdk('sdk-B');
      mockInitSdk.mockResolvedValueOnce(sdkA).mockResolvedValueOnce(sdkB);
      captureListener();

      const { rerender } = await renderHook(
        ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-A' } },
      );

      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledWith({
          mnemonic: 'word1 word2 word3',
          storageDir: '/tmp/acct-A',
          network: mockSparkNetwork.Regtest,
          leewaySatPerVbyte: 7,
          lnurlDomain: 'blink.sv',
        });
      });

      await rerender({ accountId: 'acct-B' });

      await waitFor(() => {
        expect(mockDisconnectSdk).toHaveBeenCalledWith(sdkA);
      });
      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledWith({
          mnemonic: 'word1 word2 word3',
          storageDir: '/tmp/acct-B',
          network: mockSparkNetwork.Regtest,
          leewaySatPerVbyte: 7,
          lnurlDomain: 'blink.sv',
        });
      });

      expect(mockDisconnectSdk.mock.invocationCallOrder[0]).toBeLessThan(
        mockInitSdk.mock.invocationCallOrder[1],
      );
      expect(mockRemoveSdkEventListener).toHaveBeenCalledWith(sdkA, 'listener-id');
    });

    it('never connects a run cancelled while it was still validating the network', async () => {
      // a deletion switches away from the wallet while its lifecycle holds the mnemonic
      let finishValidation: (isValid: boolean) => void = () => {};
      mockValidateStoredNetwork.mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finishValidation = resolve;
          }),
      );
      mockInitSdk.mockResolvedValue(buildSdk('sdk-B'));
      captureListener();

      const { rerender } = await renderHook(
        ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-A' } },
      );
      await waitFor(() => {
        expect(mockValidateStoredNetwork).toHaveBeenCalledTimes(1);
      });
      await rerender({ accountId: 'acct-B' });
      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledWith(
          expect.objectContaining({ storageDir: '/tmp/acct-B' }),
        );
      });

      await act(async () => {
        finishValidation(true);
        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      });

      expect(mockInitSdk).toHaveBeenCalledTimes(1);
      expect(mockInitSdk).not.toHaveBeenCalledWith(
        expect.objectContaining({ storageDir: '/tmp/acct-A' }),
      );
    });

    it('disconnects the SDK on unmount', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      captureListener();

      const { unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalled();
      });

      await unmount();

      await waitFor(() => {
        expect(mockDisconnectSdk).toHaveBeenCalledWith(sdk);
      });
    });

    it('flips status to Unavailable when accountId transitions to null after being active', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();

      const { result, rerender } = await renderHook(
        ({ accountId }: { accountId: string | null }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-1' as string | null } },
      );

      await waitFor(() => {
        expect(result.current.sdk).not.toBeNull();
      });

      await rerender({ accountId: null });

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
      });
      expect(result.current.sdk).toBeNull();
    });
  });

  describe('listener event filtering', () => {
    it('ignores events whose tag is not in REFRESH_EVENTS', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      const snapshotCallsBefore = mockGetSnapshot.mock.calls.length;

      await act(async () => {
        await listener.current?.({ tag: 'AutoOptimization' });
      });

      expect(mockGetSnapshot.mock.calls).toHaveLength(snapshotCallsBefore);
      expect(result.current.lastReceivedPaymentId).toBeNull();
    });

    /** NewDeposits only reached REFRESH_EVENTS in 0.22. If this mock ever drops the tag
     *  again the set holds `undefined`, and this refresh silently stops happening. */
    it('refreshes on a NewDeposits event', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      const snapshotCallsBefore = mockGetSnapshot.mock.calls.length;

      await act(async () => {
        await listener.current?.({ tag: 'NewDeposits' });
      });

      expect(mockGetSnapshot.mock.calls.length).toBeGreaterThan(snapshotCallsBefore);
    });

    /** A failed send is the only word a pending send gets of its failure, and it is not a
     *  refresh event: it has to reach telemetry before the refresh filter drops it. */
    it('hands a failed send to telemetry without refreshing', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();
      await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });
      const snapshotCallsBefore = mockGetSnapshot.mock.calls.length;
      const payment = { id: 'pay-1', paymentType: 0, method: 0, status: 2 };

      await act(async () => {
        await listener.current?.({ tag: 'PaymentFailed', inner: { payment } });
      });

      expect(mockMeasureObservedPayment).toHaveBeenCalledWith(payment);
      expect(mockGetSnapshot.mock.calls).toHaveLength(snapshotCallsBefore);
    });

    it('hands telemetry nothing for an event whose payment it cannot read', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();
      await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({
          tag: 'PaymentSucceeded',
          inner: { payment: { id: 'pay-1', paymentType: 1, method: 0 } },
        });
      });

      expect(mockMeasureObservedPayment).not.toHaveBeenCalled();
    });

    it('does not update lastReceivedPaymentId when the event lacks inner.payment', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({ tag: 'PaymentSucceeded', inner: undefined });
      });

      expect(result.current.lastReceivedPaymentId).toBeNull();
    });
  });

  describe('loadMore', () => {
    it('appends loaded transactions and advances the raw offset', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      captureListener();

      const newTransactions = [{ id: 'tx-1' }];
      const existingAllTransactions = [{ id: 'tx-existing' }];
      const {
        loadMoreTransactions: loadMoreMock,
        appendTransactions: appendMock,
        mergeOrderedTransactions: mergeMock,
      } = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
      loadMoreMock.mockResolvedValue({
        transactions: newTransactions,
        hasMore: true,
        rawCount: 5,
      });
      appendMock.mockImplementation((wallets: unknown[]) => [...wallets, 'appended']);

      mockGetSnapshot.mockResolvedValue({
        wallets: ['w1'],
        allTransactions: existingAllTransactions,
        hasMore: true,
        rawTransactionCount: 0,
      });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.hasMoreTransactions).toBe(true);
      });

      await act(async () => {
        await result.current.loadMore();
      });

      expect(loadMoreMock).toHaveBeenCalledWith(sdk, 0);
      expect(appendMock).toHaveBeenCalledWith(['w1'], newTransactions);
      expect(mergeMock).toHaveBeenCalledWith(existingAllTransactions, newTransactions);
      expect(result.current.allTransactions).toEqual([
        ...existingAllTransactions,
        ...newTransactions,
      ]);
      expect(result.current.hasMoreTransactions).toBe(true);
    });

    it('no-ops when hasMoreTransactions is false', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const { loadMoreTransactions: loadMoreMock } = jest.requireMock(
        '@app/self-custodial/providers/wallet-snapshot',
      );

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.sdk).not.toBeNull();
      });

      await act(async () => {
        await result.current.loadMore();
      });

      expect(loadMoreMock).not.toHaveBeenCalled();
    });

    it('no-ops when the SDK is not connected', async () => {
      const { loadMoreTransactions: loadMoreMock } = jest.requireMock(
        '@app/self-custodial/providers/wallet-snapshot',
      );

      const { result } = await renderHook(() => useSdkLifecycle(null, 0));

      await act(async () => {
        await result.current.loadMore();
      });

      expect(loadMoreMock).not.toHaveBeenCalled();
    });
  });

  describe('refreshStableBalanceActive', () => {
    it('reads user settings and flips sdkStableBalanceActive when a label exists', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetUserSettings.mockResolvedValueOnce({ stableBalanceActiveLabel: undefined });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.sdkStableBalanceActive).toBe(false);
      });

      mockGetUserSettings.mockResolvedValueOnce({ stableBalanceActiveLabel: 'USD' });

      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(result.current.sdkStableBalanceActive).toBe(true);
    });

    it('no-ops when the SDK is not connected', async () => {
      const { result } = await renderHook(() => useSdkLifecycle(null, 0));

      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(mockGetUserSettings).not.toHaveBeenCalled();
    });
  });

  describe('refreshWallets re-entrancy', () => {
    it('coalesces concurrent refresh calls via pendingRefreshRef so runOnce drains the pending flag', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      let resolveFirst: (v: {
        wallets: unknown[];
        hasMore: boolean;
        rawTransactionCount: number;
      }) => void = () => {};
      mockGetSnapshot.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      );
      mockGetSnapshot.mockResolvedValue({
        wallets: [],
        hasMore: false,
        rawTransactionCount: 0,
      });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      const callsBefore = mockGetSnapshot.mock.calls.length;

      await act(() => {
        listener.current?.({ tag: 'Synced' });
        listener.current?.({ tag: 'Synced' });
      });

      await act(async () => {
        resolveFirst({ wallets: [], hasMore: false, rawTransactionCount: 0 });
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      await waitFor(() => {
        expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore + 1);
      });
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    it('resolves each caller after its own iteration even while others keep re-arming the loop', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetSnapshot.mockResolvedValue({
        wallets: [],
        hasMore: false,
        rawTransactionCount: 0,
      });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      });

      const emptySnapshot = {
        wallets: [],
        hasMore: false,
        rawTransactionCount: 0,
      };
      const pendingSnapshots: ((value: typeof emptySnapshot) => void)[] = [];
      mockGetSnapshot.mockImplementation(
        () =>
          new Promise((resolve) => {
            pendingSnapshots.push(resolve);
          }),
      );
      const finishIteration = async () => {
        await act(async () => {
          pendingSnapshots.shift()?.(emptySnapshot);
          await new Promise<void>((r) => {
            setImmediate(r);
          });
        });
      };

      let pullSettled = false;
      await act(() => {
        // Iteration 1: the background poll's refresh is in flight.
        result.current.refreshWallets();
        // The user's pull arrives mid-iteration → served by iteration 2.
        result.current.refreshWallets().then(() => {
          pullSettled = true;
        });
      });

      await finishIteration(); // iteration 1 completes; iteration 2 starts
      expect(pullSettled).toBe(false);

      await act(() => {
        // Another poll tick re-arms the loop mid-iteration-2 — offline, this
        // repeats forever; the pull must not inherit that lifetime.
        result.current.refreshWallets();
      });

      await finishIteration(); // iteration 2 completes → the pull settles
      expect(pullSettled).toBe(true);
      // The loop is still draining the third caller.
      expect(pendingSnapshots.length + mockGetSnapshot.mock.calls.length).toBeGreaterThan(0);

      await finishIteration(); // let iteration 3 finish cleanly
    });

    it('hands overlapping callers the completion of the iteration serving them (pull-to-refresh must not retract early)', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetSnapshot.mockResolvedValue({
        wallets: [],
        hasMore: false,
        rawTransactionCount: 0,
      });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      });

      type Snapshot = {
        wallets: unknown[];
        hasMore: boolean;
        rawTransactionCount: number;
      };
      const emptySnapshot: Snapshot = {
        wallets: [],
        hasMore: false,
        rawTransactionCount: 0,
      };
      let resolveSnapshot: (value: Snapshot) => void = () => {};
      mockGetSnapshot.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSnapshot = resolve;
          }),
      );

      let firstSettled = false;
      let secondSettled = false;
      let first: Promise<void> = Promise.resolve();
      let second: Promise<void> = Promise.resolve();
      await act(() => {
        first = result.current.refreshWallets().then(() => {
          firstSettled = true;
        });
        second = result.current.refreshWallets().then(() => {
          secondSettled = true;
        });
      });

      await act(async () => {
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });
      // The overlapping call must not resolve before any snapshot landed.
      expect(secondSettled).toBe(false);

      // The queued rerun issues a second snapshot fetch; drain both.
      await act(async () => {
        resolveSnapshot(emptySnapshot);
        await new Promise<void>((r) => {
          setImmediate(r);
        });
        resolveSnapshot(emptySnapshot);
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      await act(async () => {
        await Promise.all([first, second]);
      });
      expect(firstSettled).toBe(true);
      expect(secondSettled).toBe(true);
    });
    const refreshUntilTheLoopThrows = async (
      reportingAlsoFails: boolean,
    ): Promise<{
      result: { current: ReturnType<typeof useSdkLifecycle> };
      settled: { first: boolean; queued: boolean };
    }> => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetSnapshot.mockResolvedValue({ wallets: [], hasMore: false, rawTransactionCount: 0 });

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      });

      // runOnce handles a failed refresh itself; the loop only stops when that handling
      // throws, here the SDK logger.
      const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging') as {
        logSdkEvent: jest.Mock;
      };
      logSdkEvent.mockImplementationOnce(() => {
        throw new Error('logger down');
      });
      if (reportingAlsoFails) {
        mockRecordError.mockImplementationOnce(() => {
          throw new Error('crashlytics down');
        });
      }
      const failure = deferred<never>();
      mockGetSnapshot.mockReturnValueOnce(failure.promise);

      const settled = { first: false, queued: false };
      await act(() => {
        // The first call drives the loop; the second queues behind it.
        result.current.refreshWallets().then(() => {
          settled.first = true;
        });
        result.current.refreshWallets().then(() => {
          settled.queued = true;
        });
      });

      await act(async () => {
        failure.reject(new Error('snapshot failed'));
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });
      return { result, settled };
    };

    it('releases every caller and reports the loop failure when handling a failed refresh throws', async () => {
      const { result, settled } = await refreshUntilTheLoopThrows(false);

      // Neither the caller that started the refresh nor the one queued behind it hangs.
      expect(settled).toEqual({ first: true, queued: true });
      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'logger down' }),
      );

      // The loop's lock was released, so a new call fetches again instead of queueing
      // behind a loop that is gone.
      const fetchesBefore = mockGetSnapshot.mock.calls.length;
      await act(async () => {
        await result.current.refreshWallets();
      });
      expect(mockGetSnapshot.mock.calls.length).toBe(fetchesBefore + 1);
    });

    it('still releases every caller when reporting the loop failure throws too', async () => {
      const { settled } = await refreshUntilTheLoopThrows(true);

      expect(settled).toEqual({ first: true, queued: true });
    });
  });
});

describe('useSdkLifecycle: connectivity and retries', () => {
  beforeEach(resetMocks);

  describe('offline / degraded transitions', () => {
    it('flips status to Offline when snapshot fails and connectivity is Offline', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();
      mockGetSnapshot.mockRejectedValue(new Error('snapshot failed'));

      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.getOnlineState.mockResolvedValue('offline');

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({ tag: 'Synced' });
      });

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Offline);
      });
    });

    it('flips status to Error when snapshot fails from Loading with Online connectivity', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.getOnlineState.mockResolvedValue('online');

      mockGetSnapshot.mockRejectedValue(new Error('snapshot failed'));

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({ tag: 'Synced' });
      });

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Error);
      });
    });

    it('flips to Degraded when service status indicates degradation', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      const listener = captureListener();

      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.isDegradedStatus.mockReturnValue(true);

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });

      await act(async () => {
        await listener.current?.({ tag: 'Synced' });
      });

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Degraded);
      });
    });
  });

  /** A sync that failed is tried again on the SDK's own interval, a minute, in 0.27.1 as
   *  in 0.32 (a failed wallet sync still resolves, `sdk/runtime/client.rs`): the app's
   *  10-second poll only refreshes what the wallets show. */
  describe('the 10-second poll', () => {
    const pollOf = (setIntervalSpy: jest.SpyInstance) =>
      setIntervalSpy.mock.calls.find(([, ms]) => ms === 10000)?.[0] as () => void;

    /** The jest setup mocks `currentState` as a function, so the test sets the state it
     *  runs in and puts the mock back afterwards. */
    const appState = AppState as unknown as { currentState: unknown };
    const mockedCurrentState = appState.currentState;

    afterEach(() => {
      appState.currentState = mockedCurrentState;
      jest.restoreAllMocks();
    });

    it('asks the SDK for no sync while the app is active', async () => {
      appState.currentState = 'active';
      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      const sdk = { id: 'sdk-1', getInfo: jest.fn(), syncWallet: jest.fn() };
      mockInitSdk.mockResolvedValue(sdk);
      const listener = captureListener();

      await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(listener.current).not.toBeNull();
      });
      await act(async () => {
        pollOf(setIntervalSpy)();
      });

      expect(sdk.syncWallet).not.toHaveBeenCalled();
      expect(sdk.getInfo).not.toHaveBeenCalled();
    });
  });

  describe('retryCount as effect dependency', () => {
    it('retries the entire init flow when retryCount changes', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();

      const { rerender } = await renderHook(
        ({ retry }: { retry: number }) => useSdkLifecycle('acct-1', retry),
        { initialProps: { retry: 0 } },
      );

      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledTimes(1);
      });

      await rerender({ retry: 1 });

      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledTimes(2);
      });
    });
  });
});

describe('useSdkLifecycle edge paths', () => {
  beforeEach(resetMocks);

  describe('work that lands after unmount', () => {
    it('does not connect when the network check resolves after unmount', async () => {
      const validation = deferred<boolean>();
      mockValidateStoredNetwork.mockReturnValue(validation.promise);

      const { unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(mockValidateStoredNetwork).toHaveBeenCalled();
      });

      await unmount();
      validation.resolve(true);
      await flushAsync();

      expect(mockInitSdk).not.toHaveBeenCalled();
      expect(mockDisconnectSdk).not.toHaveBeenCalled();
      expect(mockAddSdkEventListener).not.toHaveBeenCalled();
    });

    it('tears down an SDK whose initSdk resolves after unmount, without touching a listener', async () => {
      const sdk = buildSdk('sdk-late');
      const init = deferred<object>();
      mockInitSdk.mockReturnValue(init.promise);

      const { unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalled();
      });

      await unmount();
      init.resolve(sdk);
      await flushAsync();

      expect(mockDisconnectSdk).toHaveBeenCalledTimes(1);
      expect(mockDisconnectSdk).toHaveBeenCalledWith(sdk);
      expect(mockRemoveSdkEventListener).not.toHaveBeenCalled();
      expect(mockAddSdkEventListener).not.toHaveBeenCalled();
    });

    it('removes a listener that registers after unmount and disconnects again', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      const registration = deferred<string>();
      mockAddSdkEventListener.mockReturnValue(registration.promise);

      const { unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(mockAddSdkEventListener).toHaveBeenCalled();
      });

      await unmount();
      await flushAsync();
      // The cleanup already disconnected the SDK it found in the ref (no listener yet).
      expect(mockDisconnectSdk).toHaveBeenCalledTimes(1);
      expect(mockRemoveSdkEventListener).not.toHaveBeenCalled();

      registration.resolve('listener-late');
      await flushAsync();

      expect(mockRemoveSdkEventListener).toHaveBeenCalledWith(sdk, 'listener-late');
      // Looks off: the same SDK is disconnected a second time.
      expect(mockDisconnectSdk).toHaveBeenCalledTimes(2);
      expect(mockGetSnapshot).not.toHaveBeenCalled();
      expect(mockGetUserSettings).not.toHaveBeenCalled();
    });

    it('reports a disconnect failure during cleanup', async () => {
      const sdk = buildSdk('sdk-1');
      mockInitSdk.mockResolvedValue(sdk);
      captureListener();
      const error = new Error('disconnect exploded');
      mockDisconnectSdk.mockRejectedValue(error);

      const { result, unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.sdk).toBe(sdk);
      });

      await unmount();
      await flushAsync();

      expect(mockRemoveSdkEventListener).toHaveBeenCalledWith(sdk, 'listener-id');
      expect(mockRecordError).toHaveBeenCalledWith(error);
    });
  });

  describe('work for the previous account that lands after switching accounts', () => {
    const sdkA = buildSdk('sdk-A');
    const sdkB = buildSdk('sdk-B');

    /** Routes initSdk by the account's storage dir so each account gets its own SDK. */
    const initSdkPerAccount = (forA: () => Promise<object>) => {
      mockInitSdk.mockImplementation((config: { storageDir: string }) =>
        config.storageDir === '/tmp/acct-A' ? forA() : Promise.resolve(sdkB),
      );
    };

    const renderAccount = async () =>
      await renderHook(({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0), {
        initialProps: { accountId: 'acct-A' },
      });

    const switchToBAndWaitReady = async (
      hook: Awaited<ReturnType<typeof renderAccount>>,
    ): Promise<void> => {
      await hook.rerender({ accountId: 'acct-B' });
      await waitFor(() => {
        expect(hook.result.current.sdk).toBe(sdkB);
      });
      await waitFor(() => {
        expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      });
    };

    it("keeps the new account Ready when the old account's mnemonic lookup resolves empty", async () => {
      const lookupA = deferred<{ status: 'absent' }>();
      mockReadMnemonicWithStatus.mockImplementation((id: string) =>
        id === 'acct-A'
          ? lookupA.promise
          : Promise.resolve({ status: 'found', value: 'word1 word2 word3' }),
      );
      initSdkPerAccount(() => Promise.resolve(sdkA));

      const hook = await renderAccount();
      await switchToBAndWaitReady(hook);

      lookupA.resolve({ status: 'absent' });
      await flushAsync();

      expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(hook.result.current.sdk).toBe(sdkB);
      expect(mockValidateStoredNetwork).toHaveBeenCalledTimes(1);
      expect(mockValidateStoredNetwork).toHaveBeenCalledWith('acct-B', mockSparkNetwork.Regtest);
    });

    it("keeps the new account Ready when the old account's mnemonic lookup fails late", async () => {
      const lookupA = deferred<{ status: 'failed'; err: Error }>();
      mockReadMnemonicWithStatus.mockImplementation((id: string) =>
        id === 'acct-A'
          ? lookupA.promise
          : Promise.resolve({ status: 'found', value: 'word1 word2 word3' }),
      );
      initSdkPerAccount(() => Promise.resolve(sdkA));

      const hook = await renderAccount();
      await switchToBAndWaitReady(hook);

      lookupA.resolve({ status: 'failed', err: new Error('keystore locked') });
      await flushAsync();

      expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(hook.result.current.sdk).toBe(sdkB);
    });

    it("keeps the new account Ready when the old account's network check fails late", async () => {
      const validationA = deferred<boolean>();
      mockValidateStoredNetwork.mockImplementation((id: string) =>
        id === 'acct-A' ? validationA.promise : Promise.resolve(true),
      );
      initSdkPerAccount(() => Promise.resolve(sdkA));

      const hook = await renderAccount();
      await waitFor(() => {
        expect(mockValidateStoredNetwork).toHaveBeenCalledWith('acct-A', mockSparkNetwork.Regtest);
      });
      await switchToBAndWaitReady(hook);

      validationA.resolve(false);
      await flushAsync();

      expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(mockInitSdk).toHaveBeenCalledTimes(1);
      expect(mockInitSdk).toHaveBeenCalledWith(
        expect.objectContaining({ storageDir: '/tmp/acct-B' }),
      );
    });

    it("reports the old account's late init failure but keeps the new account Ready", async () => {
      const initA = deferred<object>();
      initSdkPerAccount(() => initA.promise);
      const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging');

      const hook = await renderAccount();
      await waitFor(() => {
        expect(mockInitSdk).toHaveBeenCalledWith(
          expect.objectContaining({ storageDir: '/tmp/acct-A' }),
        );
      });
      await switchToBAndWaitReady(hook);

      const error = new Error('init exploded');
      initA.reject(error);
      await flushAsync();

      expect(logSdkEvent).toHaveBeenCalledWith('error', 'SDK init failed: Error: init exploded');
      expect(mockRecordError).toHaveBeenCalledWith(error);
      expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(hook.result.current.sdk).toBe(sdkB);
    });

    it("ignores the old SDK's events once the new account is connected", async () => {
      initSdkPerAccount(() => Promise.resolve(sdkA));
      const listeners = new Map<unknown, SdkEventListener>();
      mockAddSdkEventListener.mockImplementation((sdk: unknown, onEvent: SdkEventListener) => {
        listeners.set(sdk, onEvent);
        return Promise.resolve(`listener-${(sdk as { id: string }).id}`);
      });

      const hook = await renderAccount();
      await waitFor(() => {
        expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
      });
      await switchToBAndWaitReady(hook);
      await flushAsync();
      const snapshotCalls = mockGetSnapshot.mock.calls.length;

      await act(async () => {
        await listeners.get(sdkA)?.({
          tag: 'PaymentSucceeded',
          inner: { payment: { id: 'late' } },
        });
      });

      // Without the guard the old listener would refresh the new SDK held in the ref.
      expect(mockGetSnapshot.mock.calls).toHaveLength(snapshotCalls);
      expect(hook.result.current.lastReceivedPaymentId).toBeNull();
      expect(hook.result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    it("drops the old SDK's user settings that resolve after the switch", async () => {
      initSdkPerAccount(() => Promise.resolve(sdkA));
      captureListener();
      const settingsA = deferred<{ stableBalanceActiveLabel?: string }>();
      mockGetUserSettings.mockImplementation((sdk: unknown) =>
        sdk === sdkA ? settingsA.promise : Promise.resolve({ stableBalanceActiveLabel: undefined }),
      );

      const hook = await renderAccount();
      await waitFor(() => {
        expect(mockGetUserSettings).toHaveBeenCalledWith(sdkA);
      });
      await switchToBAndWaitReady(hook);
      await waitFor(() => {
        expect(hook.result.current.sdkStableBalanceActive).toBe(false);
      });

      settingsA.resolve({ stableBalanceActiveLabel: 'USD' });
      await flushAsync();

      expect(hook.result.current.sdkStableBalanceActive).toBe(false);
    });
  });

  describe('connect-time user settings', () => {
    it('logs and leaves the stable-balance flag unset when getUserSettings fails', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetUserSettings.mockRejectedValue(new Error('settings exploded'));
      const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging');

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(logSdkEvent).toHaveBeenCalledWith(
          'error',
          'getUserSettings failed: Error: settings exploded',
        );
      });
      expect(result.current.sdkStableBalanceActive).toBeUndefined();
    });
  });

  describe('refresh failure status transitions', () => {
    const readySnapshot = {
      wallets: [],
      allTransactions: [],
      hasMore: false,
      rawTransactionCount: 0,
    };

    const renderReady = async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const rendered = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(rendered.result.current.status).not.toBe(ActiveWalletStatus.Loading);
      });
      return rendered;
    };

    it('goes from Loading to Error when the connectivity check is inconclusive, and logs a breadcrumb', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));
      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.getOnlineState.mockResolvedValue('unknown');

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

      await waitFor(() => {
        expect(result.current.status).toBe(ActiveWalletStatus.Error);
      });
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(
        '[SparkSDK] connectivity check failed; preserving previous status',
      );
    });

    it('keeps Ready when a later refresh fails and connectivity is inconclusive', async () => {
      const { result } = await renderReady();
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);

      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));
      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.getOnlineState.mockResolvedValue('unknown');

      await act(async () => {
        await result.current.refreshWallets();
      });

      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(
        '[SparkSDK] connectivity check failed; preserving previous status',
      );
    });

    it('goes from Ready to Offline when a refresh fails even though connectivity reads online', async () => {
      const { result } = await renderReady();
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);

      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));

      await act(async () => {
        await result.current.refreshWallets();
      });

      expect(result.current.status).toBe(ActiveWalletStatus.Offline);
    });

    it('keeps Degraded when a refresh fails while connectivity reads online', async () => {
      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.isDegradedStatus.mockReturnValue(true);
      const { result } = await renderReady();
      expect(result.current.status).toBe(ActiveWalletStatus.Degraded);

      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));

      await act(async () => {
        await result.current.refreshWallets();
      });

      expect(result.current.status).toBe(ActiveWalletStatus.Degraded);
    });

    it('schedules a backoff retry that refreshes again while the SDK is still connected', async () => {
      const { result } = await renderReady();
      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));

      await act(async () => {
        await result.current.refreshWallets();
      });
      expect(mockScheduledRetries).toHaveLength(1);

      mockGetSnapshot.mockResolvedValue(readySnapshot);
      const callsBefore = mockGetSnapshot.mock.calls.length;
      await act(async () => {
        mockScheduledRetries[0]();
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore + 1);
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    it('makes the scheduled backoff retry a no-op once the SDK is gone', async () => {
      const { result, unmount } = await renderReady();
      mockGetSnapshot.mockRejectedValue(new Error('snapshot exploded'));

      await act(async () => {
        await result.current.refreshWallets();
      });
      expect(mockScheduledRetries).toHaveLength(1);

      await unmount();
      const callsBefore = mockGetSnapshot.mock.calls.length;
      await act(async () => {
        mockScheduledRetries[0]();
      });

      expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore);
    });
  });

  describe('refreshes that outlive their SDK', () => {
    it('discards a snapshot that resolves after the account went away', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const snapshot = deferred<object>();
      mockGetSnapshot.mockReturnValue(snapshot.promise);
      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');

      const { result, rerender } = await renderHook(
        ({ accountId }: { accountId: string | null }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-1' as string | null } },
      );
      await waitFor(() => {
        expect(mockGetSnapshot).toHaveBeenCalled();
      });

      await rerender({ accountId: null });
      await act(async () => {
        snapshot.resolve({
          wallets: [{ id: 'stale' }],
          allTransactions: [{ id: 'stale-tx' }],
          hasMore: true,
          rawTransactionCount: 3,
        });
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
      expect(result.current.wallets).toEqual([]);
      expect(result.current.allTransactions).toEqual([]);
      expect(result.current.hasMoreTransactions).toBe(false);
      expect(isOnline.getServiceStatus).not.toHaveBeenCalled();
    });

    it('discards a snapshot failure that lands after the account went away', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const snapshot = deferred<object>();
      mockGetSnapshot.mockReturnValue(snapshot.promise);
      const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
      isOnline.getOnlineState.mockResolvedValue('offline');

      const { result, rerender } = await renderHook(
        ({ accountId }: { accountId: string | null }) => useSdkLifecycle(accountId, 0),
        { initialProps: { accountId: 'acct-1' as string | null } },
      );
      await waitFor(() => {
        expect(mockGetSnapshot).toHaveBeenCalled();
      });

      await rerender({ accountId: null });
      await act(async () => {
        snapshot.reject(new Error('snapshot exploded'));
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      expect(isOnline.getOnlineState).toHaveBeenCalled();
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
      expect(mockScheduledRetries).toHaveLength(0);
    });

    it('resolves refreshWallets immediately without an SDK', async () => {
      const { result } = await renderHook(() => useSdkLifecycle(null, 0));

      await act(async () => {
        await result.current.refreshWallets();
      });

      expect(mockGetSnapshot).not.toHaveBeenCalled();
    });
  });

  describe('foreground and polling refreshes', () => {
    it('refreshes when the app returns to the foreground, not when it backgrounds', async () => {
      const handlers: ((state: string) => void)[] = [];
      const remove = jest.fn();
      const addEventListenerSpy = jest.fn((...args: unknown[]) => {
        handlers.push(args[1] as (state: string) => void);
        return { remove } as ReturnType<typeof AppState.addEventListener>;
      });
      const restoreAddEventListener = overrideAppState(
        'addEventListener',
        addEventListenerSpy as typeof AppState.addEventListener,
      );

      try {
        mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
        captureListener();
        const { result, unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
        await waitFor(() => {
          expect(result.current.status).toBe(ActiveWalletStatus.Ready);
        });
        expect(addEventListenerSpy).toHaveBeenCalledWith('change', expect.any(Function));
        const callsBefore = mockGetSnapshot.mock.calls.length;

        await act(async () => {
          for (const handler of handlers) handler('background');
        });
        expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore);

        await act(async () => {
          for (const handler of handlers) handler('active');
          await new Promise<void>((r) => {
            setImmediate(r);
          });
        });
        expect(mockGetSnapshot.mock.calls.length).toBeGreaterThan(callsBefore);

        await unmount();
        expect(remove).toHaveBeenCalled();
      } finally {
        restoreAddEventListener();
      }
    });

    it('polls every 10s only while an SDK is connected and the app is active', async () => {
      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      const restoreCurrentState = overrideAppState('currentState', 'active');

      try {
        mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
        captureListener();
        const { result, rerender } = await renderHook(
          ({ accountId }: { accountId: string | null }) => useSdkLifecycle(accountId, 0),
          { initialProps: { accountId: null as string | null } },
        );

        const pollCall = setIntervalSpy.mock.calls.find(([, delay]) => delay === 10000);
        expect(pollCall).toBeDefined();
        const poll = pollCall?.[0] as () => void;

        // No SDK yet: the tick does nothing.
        await act(async () => {
          poll();
        });
        expect(mockGetSnapshot).not.toHaveBeenCalled();

        await rerender({ accountId: 'acct-1' });
        await waitFor(() => {
          expect(result.current.status).toBe(ActiveWalletStatus.Ready);
        });
        const callsBefore = mockGetSnapshot.mock.calls.length;

        setCurrentAppState('background');
        await act(async () => {
          poll();
        });
        expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore);

        setCurrentAppState('active');
        await act(async () => {
          poll();
          await new Promise<void>((r) => {
            setImmediate(r);
          });
        });
        expect(mockGetSnapshot.mock.calls).toHaveLength(callsBefore + 1);
      } finally {
        restoreCurrentState();
        setIntervalSpy.mockRestore();
      }
    });
  });

  describe('failure logging', () => {
    it('logs a loadMore failure and clears loadingMore', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const { loadMoreTransactions: loadMoreMock } = jest.requireMock(
        '@app/self-custodial/providers/wallet-snapshot',
      );
      loadMoreMock.mockRejectedValueOnce(new Error('page exploded'));
      mockGetSnapshot.mockResolvedValue({
        wallets: ['w1'],
        allTransactions: [],
        hasMore: true,
        rawTransactionCount: 2,
      });
      const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging');

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.hasMoreTransactions).toBe(true);
      });

      await act(async () => {
        await result.current.loadMore();
      });

      expect(logSdkEvent).toHaveBeenCalledWith(
        'error',
        'Failed to load more transactions: Error: page exploded',
      );
      expect(result.current.loadingMore).toBe(false);
      expect(result.current.hasMoreTransactions).toBe(true);
      expect(result.current.wallets).toEqual(['w1']);
    });

    it('logs and reports a refreshStableBalanceActive failure, keeping the last flag', async () => {
      mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
      captureListener();
      const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging');

      const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
      await waitFor(() => {
        expect(result.current.sdkStableBalanceActive).toBe(false);
      });

      const error = new Error('settings exploded');
      mockGetUserSettings.mockRejectedValueOnce(error);
      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(logSdkEvent).toHaveBeenCalledWith(
        'error',
        'Failed to refresh user settings: Error: settings exploded',
      );
      expect(mockRecordError).toHaveBeenCalledWith(error);
      expect(result.current.sdkStableBalanceActive).toBe(false);
    });
  });
});

describe('useSdkLifecycle paging when the account switches or a page fails', () => {
  beforeEach(resetMocks);

  it('drops a page that lands after the account has switched', async () => {
    mockInitSdk.mockResolvedValueOnce(buildSdk('sdk-A')).mockResolvedValueOnce(buildSdk('sdk-B'));
    captureListener();
    mockGetSnapshot.mockResolvedValue({
      wallets: [],
      allTransactions: [],
      hasMore: true,
      rawTransactionCount: 0,
    });
    const { loadMoreTransactions: loadMoreMock, mergeOrderedTransactions: mergeMock } =
      jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    let resolvePageOfA: (page: unknown) => void = () => {};
    loadMoreMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePageOfA = resolve;
        }),
    );

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.hasMoreTransactions).toBe(true));

    let pageOfA: Promise<void> = Promise.resolve();
    await act(() => {
      pageOfA = result.current.loadMore();
    });

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(result.current.connectedAccountId).toBe('acct-B'));

    await act(async () => {
      resolvePageOfA({
        transactions: [{ id: 'older-payment-of-a' }],
        hasMore: false,
        rawCount: 1,
      });
      await pageOfA;
    });

    expect(mergeMock).not.toHaveBeenCalled();
    expect(result.current.allTransactions).toEqual([]);
  });

  it('logs a page that fails and stops loading', async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    captureListener();
    mockGetSnapshot.mockResolvedValue({
      wallets: [],
      allTransactions: [],
      hasMore: true,
      rawTransactionCount: 0,
    });
    const { loadMoreTransactions: loadMoreMock } = jest.requireMock(
      '@app/self-custodial/providers/wallet-snapshot',
    );
    loadMoreMock.mockRejectedValueOnce(new Error('page failed'));
    const { logSdkEvent } = jest.requireMock('@app/self-custodial/logging');

    const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));
    await waitFor(() => expect(result.current.hasMoreTransactions).toBe(true));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(logSdkEvent).toHaveBeenCalledWith(
      'error',
      'Failed to load more transactions: Error: page failed',
    );
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.hasMoreTransactions).toBe(true);
  });

  it('starts the new account from its own first page', async () => {
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(buildSdk('sdk-A')).mockResolvedValueOnce(sdkB);
    captureListener();
    mockGetSnapshot.mockResolvedValueOnce({
      wallets: [],
      allTransactions: [],
      hasMore: true,
      rawTransactionCount: 250,
    });

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.hasMoreTransactions).toBe(true));

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(result.current.connectedAccountId).toBe('acct-B'));
    await waitFor(() =>
      expect(mockGetSnapshot.mock.calls.some(([sdk]) => sdk === sdkB)).toBe(true),
    );

    const firstSnapshotOfB = mockGetSnapshot.mock.calls.find(([sdk]) => sdk === sdkB);
    expect(firstSnapshotOfB).toEqual([sdkB, 0]);
  });

  it("pages the new account on its own while the previous account's page is on its way", async () => {
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(buildSdk('sdk-A')).mockResolvedValueOnce(sdkB);
    captureListener();
    mockGetSnapshot
      .mockResolvedValueOnce({
        wallets: [],
        allTransactions: [],
        hasMore: true,
        rawTransactionCount: 250,
      })
      .mockResolvedValue({
        wallets: [],
        allTransactions: [],
        hasMore: true,
        rawTransactionCount: 20,
      });
    const { loadMoreTransactions: loadMoreMock } = jest.requireMock(
      '@app/self-custodial/providers/wallet-snapshot',
    );
    let resolvePageOfA: (page: unknown) => void = () => {};
    let resolvePageOfB: (page: unknown) => void = () => {};
    loadMoreMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePageOfA = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePageOfB = resolve;
          }),
      );

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.hasMoreTransactions).toBe(true));
    let pageOfA: Promise<void> = Promise.resolve();
    await act(() => {
      pageOfA = result.current.loadMore();
    });

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(result.current.connectedAccountId).toBe('acct-B'));
    await waitFor(() => expect(result.current.hasMoreTransactions).toBe(true));
    expect(result.current.loadingMore).toBe(false);

    let pageOfB: Promise<void> = Promise.resolve();
    await act(() => {
      pageOfB = result.current.loadMore();
    });
    expect(loadMoreMock).toHaveBeenLastCalledWith(sdkB, 20);

    await act(async () => {
      resolvePageOfA({
        transactions: [{ id: 'older-payment-of-a' }],
        hasMore: false,
        rawCount: 1,
      });
      await pageOfA;
    });
    expect(result.current.loadingMore).toBe(true);

    await act(async () => {
      resolvePageOfB({
        transactions: [{ id: 'older-payment-of-b' }],
        hasMore: false,
        rawCount: 5,
      });
      await pageOfB;
    });
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.hasMoreTransactions).toBe(false);
    expect(result.current.allTransactions).toEqual([{ id: 'older-payment-of-b' }]);
  });
});

describe('useSdkLifecycle balance when the account switches during a refresh', () => {
  beforeEach(resetMocks);

  const deferred = <T>() => {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  it("keeps the new account loading when the previous account's refresh finishes after the switch", async () => {
    const sdkA = buildSdk('sdk-A');
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(sdkA).mockResolvedValueOnce(sdkB);
    const listener = captureListener();
    const { getServiceStatus: getServiceStatusMock } = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    );
    const snapshotOfB = deferred<unknown>();
    mockGetSnapshot.mockImplementation((sdk: unknown) =>
      sdk === sdkB
        ? snapshotOfB.promise
        : Promise.resolve({
            wallets: [{ id: 'btc-of-a' }],
            allTransactions: [],
            hasMore: false,
            rawTransactionCount: 0,
          }),
    );

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Ready));

    const statusOfA = deferred<number>();
    getServiceStatusMock.mockImplementationOnce(() => statusOfA.promise);
    await act(() => {
      listener.current?.({ tag: 'Synced' });
    });
    await waitFor(() => expect(getServiceStatusMock).toHaveBeenCalledTimes(2));

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(result.current.connectedAccountId).toBe('acct-B'));
    await act(async () => {
      statusOfA.resolve(0);
    });

    expect(result.current.status).toBe(ActiveWalletStatus.Loading);
    expect(result.current.wallets).toEqual([]);
  });

  it("asks the new account for its balance without waiting on the previous account's refresh", async () => {
    const sdkA = buildSdk('sdk-A');
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(sdkA).mockResolvedValueOnce(sdkB);
    const listener = captureListener();
    const snapshotOfA = deferred<unknown>();
    mockGetSnapshot
      .mockResolvedValueOnce({
        wallets: [{ id: 'btc-of-a' }],
        allTransactions: [],
        hasMore: false,
        rawTransactionCount: 0,
      })
      .mockImplementationOnce(() => snapshotOfA.promise)
      .mockResolvedValue({
        wallets: [{ id: 'btc-of-b' }],
        allTransactions: [],
        hasMore: false,
        rawTransactionCount: 0,
      });

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Ready));
    await act(() => {
      listener.current?.({ tag: 'Synced' });
    });
    await waitFor(() => expect(mockGetSnapshot).toHaveBeenCalledTimes(2));

    await rerender({ accountId: 'acct-B' });

    await waitFor(() => expect(result.current.wallets).toEqual([{ id: 'btc-of-b' }]));
    expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    expect(mockGetSnapshot).toHaveBeenLastCalledWith(sdkB, 0);

    await act(async () => {
      snapshotOfA.resolve({
        wallets: [{ id: 'btc-of-a' }],
        allTransactions: [],
        hasMore: false,
        rawTransactionCount: 0,
      });
    });
    expect(result.current.wallets).toEqual([{ id: 'btc-of-b' }]);
  });

  const snapshotOf = (walletId: string) => ({
    wallets: [{ id: walletId }],
    allTransactions: [],
    hasMore: false,
    rawTransactionCount: 0,
  });
  const snapshotCallsFor = (sdk: object) =>
    mockGetSnapshot.mock.calls.filter(([calledWith]) => calledWith === sdk).length;

  it("settles a refresh queued on the previous account's loop without rerunning it", async () => {
    const sdkA = buildSdk('sdk-A');
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(sdkA).mockResolvedValueOnce(sdkB);
    const listener = captureListener();
    const snapshotOfA = deferred<unknown>();
    mockGetSnapshot
      .mockResolvedValueOnce(snapshotOf('btc-of-a'))
      .mockImplementationOnce(() => snapshotOfA.promise)
      .mockResolvedValue(snapshotOf('btc-of-b'));

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Ready));
    await act(() => {
      listener.current?.({ tag: 'Synced' });
    });
    await waitFor(() => expect(snapshotCallsFor(sdkA)).toBe(2));

    let queuedSettled = false;
    await act(() => {
      result.current.refreshWallets().then(() => {
        queuedSettled = true;
      });
    });

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(result.current.wallets).toEqual([{ id: 'btc-of-b' }]));
    expect(queuedSettled).toBe(false);

    await act(async () => {
      snapshotOfA.resolve(snapshotOf('btc-of-a'));
    });

    await waitFor(() => expect(queuedSettled).toBe(true));
    expect(snapshotCallsFor(sdkA)).toBe(2);
    expect(result.current.wallets).toEqual([{ id: 'btc-of-b' }]);
  });

  it("keeps the new account's loop when the previous account's loop ends after it started", async () => {
    const sdkA = buildSdk('sdk-A');
    const sdkB = buildSdk('sdk-B');
    mockInitSdk.mockResolvedValueOnce(sdkA).mockResolvedValueOnce(sdkB);
    const listener = captureListener();
    const snapshotOfA = deferred<unknown>();
    const firstSnapshotOfB = deferred<unknown>();
    let callsOfA = 0;
    let callsOfB = 0;
    mockGetSnapshot.mockImplementation((sdk: unknown) => {
      if (sdk === sdkA) {
        callsOfA += 1;
        return callsOfA === 1 ? Promise.resolve(snapshotOf('btc-of-a')) : snapshotOfA.promise;
      }
      callsOfB += 1;
      return callsOfB === 1 ? firstSnapshotOfB.promise : Promise.resolve(snapshotOf('btc-of-b'));
    });

    const { result, rerender } = await renderHook(
      ({ accountId }: { accountId: string }) => useSdkLifecycle(accountId, 0),
      { initialProps: { accountId: 'acct-A' } },
    );
    await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Ready));
    await act(() => {
      listener.current?.({ tag: 'Synced' });
    });
    await waitFor(() => expect(snapshotCallsFor(sdkA)).toBe(2));

    await rerender({ accountId: 'acct-B' });
    await waitFor(() => expect(snapshotCallsFor(sdkB)).toBe(1));

    await act(async () => {
      snapshotOfA.resolve(snapshotOf('btc-of-a'));
    });

    /** Queued behind the new account's loop still in flight, not a second loop beside it. */
    let queuedSettled = false;
    await act(() => {
      result.current.refreshWallets().then(() => {
        queuedSettled = true;
      });
    });
    expect(snapshotCallsFor(sdkB)).toBe(1);

    await act(async () => {
      firstSnapshotOfB.resolve(snapshotOf('btc-of-b'));
    });

    await waitFor(() => expect(queuedSettled).toBe(true));
    expect(snapshotCallsFor(sdkB)).toBe(2);
    expect(result.current.wallets).toEqual([{ id: 'btc-of-b' }]);
  });
});

describe('useSdkLifecycle: payment observers', () => {
  beforeEach(resetMocks);

  /** The splash hears a payment ahead of the refresh. The refresh and the id behind the
   *  stable-balance conversion must land whatever that observer does. */
  it('refreshes and surfaces the payment when a succeeded-payment observer throws', async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    const listener = captureListener();
    const unsubscribe = onSucceededPayment(() => {
      throw new Error('observer broke');
    });

    const { result } = await renderHook(() => useSdkLifecycle('acct-1', 0));

    await waitFor(() => {
      expect(listener.current).not.toBeNull();
    });

    const snapshotCallsBefore = mockGetSnapshot.mock.calls.length;

    await act(async () => {
      await listener.current?.({
        tag: 'PaymentSucceeded',
        inner: { payment: { id: 'p1', paymentType: 1, method: 0, status: 0 } },
      });
    });
    unsubscribe();

    expect(mockGetSnapshot.mock.calls).toHaveLength(snapshotCallsBefore + 1);
    expect(result.current.lastReceivedPaymentId).toBe('p1');
  });

  it('refreshes when a new-deposits observer throws', async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    const listener = captureListener();
    const unsubscribe = onNewDeposits(() => {
      throw new Error('observer broke');
    });

    await renderHook(() => useSdkLifecycle('acct-1', 0));

    await waitFor(() => {
      expect(listener.current).not.toBeNull();
    });
    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    const snapshotCallsBefore = mockGetSnapshot.mock.calls.length;

    await act(async () => {
      await listener.current?.({
        tag: 'NewDeposits',
        inner: { newDeposits: [{ txid: 't1', vout: 0 }] },
      });
    });
    unsubscribe();

    expect(mockGetSnapshot.mock.calls).toHaveLength(snapshotCallsBefore + 1);
  });

  const payment = (id: string) => ({ id, paymentType: 1, method: 0, status: 0 });
  const deposit = (txid: string, isMature: boolean) => ({ txid, vout: 0, isMature });

  /** Connects, and hands back what the splash's `NewDeposits` observer heard. */
  const connectWithDepositObserver = async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    const listener = captureListener();
    const heard: { txid: string }[][] = [];
    const unsubscribe = onNewDeposits((deposits) => {
      heard.push([...deposits] as { txid: string }[]);
    });
    const hook = await renderHook(() => useSdkLifecycle('acct-1', 0));
    await waitFor(() => {
      expect(listener.current).not.toBeNull();
    });
    const send = async (event: { tag: string; inner?: unknown }) => {
      await act(async () => {
        await listener.current?.(event);
      });
    };
    return { heard, send, unsubscribe, hook };
  };

  it('drops the deposits the first sync turns up and forwards later ones', async () => {
    const { heard, send, unsubscribe } = await connectWithDepositObserver();

    await send({ tag: 'NewDeposits', inner: { newDeposits: [deposit('old', false)] } });
    await send({ tag: 'Synced' });
    await send({ tag: 'NewDeposits', inner: { newDeposits: [deposit('new', false)] } });
    unsubscribe();

    expect(heard).toEqual([[expect.objectContaining({ txid: 'new' })]]);
  });

  /** A restore whose first deposit scan failed: the next scan reports the old unclaimed
   *  deposits as new. A live one comes from the mempool, immature. */
  it('on storage created by this connect, forwards only immature deposits', async () => {
    mockStorageExists.mockResolvedValue(false);
    const { heard, send, unsubscribe } = await connectWithDepositObserver();

    await send({ tag: 'Synced' });
    await send({
      tag: 'NewDeposits',
      inner: { newDeposits: [deposit('old', true), deposit('live', false)] },
    });
    await send({ tag: 'NewDeposits', inner: { newDeposits: [deposit('old-2', true)] } });
    unsubscribe();

    expect(mockStorageExists).toHaveBeenCalledWith('/tmp/acct-1');
    expect(heard).toEqual([[expect.objectContaining({ txid: 'live' })]]);
  });

  /** It confirmed while the app was in the background: a real arrival. */
  it('on storage that already existed, forwards a mature deposit', async () => {
    const { heard, send, unsubscribe } = await connectWithDepositObserver();

    await send({ tag: 'Synced' });
    await send({
      tag: 'NewDeposits',
      inner: { newDeposits: [deposit('confirmed', true)] },
    });
    unsubscribe();

    expect(heard).toEqual([[expect.objectContaining({ txid: 'confirmed' })]]);
  });

  it('treats storage it cannot check as existing', async () => {
    mockStorageExists.mockRejectedValue(new Error('unreadable'));
    const { heard, send, unsubscribe, hook } = await connectWithDepositObserver();

    await send({ tag: 'Synced' });
    await send({
      tag: 'NewDeposits',
      inner: { newDeposits: [deposit('confirmed', true)] },
    });
    unsubscribe();

    expect(hook.result.current.sdk).not.toBeNull();
    expect(heard).toEqual([[expect.objectContaining({ txid: 'confirmed' })]]);
  });

  it('marks a success live when the same payment was reported pending first', async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    const listener = captureListener();
    const live: boolean[] = [];
    const unsubscribe = onSucceededPayment((_payment, info) => {
      live.push(info.claimSeenLive);
    });
    await renderHook(() => useSdkLifecycle('acct-1', 0));
    await waitFor(() => {
      expect(listener.current).not.toBeNull();
    });

    await act(async () => {
      await listener.current?.({
        tag: 'PaymentPending',
        inner: { payment: payment('p1') },
      });
      await listener.current?.({
        tag: 'PaymentSucceeded',
        inner: { payment: payment('p1') },
      });
      await listener.current?.({
        tag: 'PaymentSucceeded',
        inner: { payment: payment('p2') },
      });
    });
    unsubscribe();

    expect(live).toEqual([true, false]);
  });

  it('forgets the pending payments of a wallet that disconnects', async () => {
    mockInitSdk.mockResolvedValue(buildSdk('sdk-1'));
    const listener = captureListener();
    const live: boolean[] = [];
    const unsubscribe = onSucceededPayment((_payment, info) => {
      live.push(info.claimSeenLive);
    });
    const { unmount } = await renderHook(() => useSdkLifecycle('acct-1', 0));
    await waitFor(() => {
      expect(listener.current).not.toBeNull();
    });

    await act(async () => {
      await listener.current?.({
        tag: 'PaymentPending',
        inner: { payment: payment('p1') },
      });
    });
    await unmount();
    emitSucceededPayment(payment('p1') as never);
    unsubscribe();

    expect(live).toEqual([false]);
  });
});
