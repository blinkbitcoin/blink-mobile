import { useAutoConvertListener } from '@app/self-custodial/hooks/use-auto-convert-listener';
import { renderHook, waitFor } from '@testing-library/react-native';

const mockExecuteAutoConvert = jest.fn();
const mockWaitForPaymentCompleted = jest.fn();
const mockFindPendingAutoConvert = jest.fn();
const mockFindRecentConversionId = jest.fn();
const mockListPendingAutoConverts = jest.fn();
const mockListAutoConvertPairings = jest.fn();
const mockMarkAutoConvertPairing = jest.fn();
const mockPruneExpiredAutoConverts = jest.fn();
const mockPruneExpiredAutoConvertPairings = jest.fn();
const mockRecordAutoConvertAttempt = jest.fn();
const mockRemovePendingAutoConvert = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();
const mockUseRemoteConfig = jest.fn();
const mockUsePriceConversion = jest.fn();
const mockRefreshWallets = jest.fn();

jest.mock('@app/self-custodial/auto-convert', () => ({
  AutoConvertStatus: {
    Converted: 'converted',
    AlreadyConverted: 'already-converted',
    SkippedBelowMin: 'skipped-below-min',
    SkippedStableBalanceActive: 'skipped-stable-balance-active',
    Failed: 'failed',
  },
  executeAutoConvert: (...args: unknown[]) => mockExecuteAutoConvert(...args),
  findPendingAutoConvert: (...args: unknown[]) => mockFindPendingAutoConvert(...args),
  findRecentConversionId: (...args: unknown[]) => mockFindRecentConversionId(...args),
  listAutoConvertPairings: (...args: unknown[]) => mockListAutoConvertPairings(...args),
  listPendingAutoConverts: (...args: unknown[]) => mockListPendingAutoConverts(...args),
  markAutoConvertPairing: (...args: unknown[]) => mockMarkAutoConvertPairing(...args),
  pruneExpiredAutoConvertPairings: (...args: unknown[]) =>
    mockPruneExpiredAutoConvertPairings(...args),
  pruneExpiredAutoConverts: (...args: unknown[]) => mockPruneExpiredAutoConverts(...args),
  recordAutoConvertAttempt: (...args: unknown[]) => mockRecordAutoConvertAttempt(...args),
  removePendingAutoConvert: (...args: unknown[]) => mockRemovePendingAutoConvert(...args),
  waitForPaymentCompleted: (...args: unknown[]) => mockWaitForPaymentCompleted(...args),
}));

const AutoConvertStatus = {
  Converted: 'converted',
  AlreadyConverted: 'already-converted',
  SkippedBelowMin: 'skipped-below-min',
  SkippedStableBalanceActive: 'skipped-stable-balance-active',
  Failed: 'failed',
} as const;

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => mockUseRemoteConfig(),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => mockUsePriceConversion(),
}));

let mockIsAnonMode = false;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));

let mockHasSparkToken = true;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useHasSparkToken: () => mockHasSparkToken,
}));

const mockAddBounded = jest.fn();
jest.mock('@app/utils/bounded-collections', () => {
  const actual = jest.requireActual('@app/utils/bounded-collections');
  return {
    ...actual,
    addBounded: (...args: unknown[]) => {
      mockAddBounded(...args);
      return actual.addBounded(...args);
    },
  };
});

// Regression guard: the listener must stay silent. If anyone re-introduces a
// toast on auto-convert outcomes, this mock crashes the test loudly.
jest.mock('@app/utils/toast', () => ({
  toastShow: () => {
    throw new Error('auto-convert listener must not surface a toast');
  },
}));

const mockCrashRecordError = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockCrashRecordError, log: jest.fn() }),
  }),
);

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  GetPaymentRequest: { create: (p: unknown) => p },
  ListPaymentsRequest: { create: (p: unknown) => p },
  PaymentDetails: {
    Lightning: {
      instanceOf: (d: unknown) =>
        typeof d === 'object' && d !== null && (d as { tag?: string }).tag === 'Lightning',
    },
  },
}));

type ListenerSdk = {
  getPayment: jest.Mock;
  listPayments: jest.Mock;
};

const makeSdk = (overrides: Partial<ListenerSdk> = {}): ListenerSdk => ({
  getPayment: jest.fn(),
  listPayments: jest.fn(),
  ...overrides,
});

const makeLightningPayment = (invoice: string, amount = 5000n) => ({
  id: `pid-${invoice}`,
  amount,
  details: { tag: 'Lightning', inner: { invoice } },
});

const baseRemoteConfig = {
  autoConvertMaxAttempts: 3,
  autoConvertPollMaxAttempts: 7,
  autoConvertPollIntervalMs: 2000,
};

const makeRecord = (overrides: Partial<Record<string, unknown>> = {}) => ({
  paymentRequest: 'lnbc1',
  amountSats: 5000,
  createdAtMs: 1_000_000,
  attempts: 0,
  lastAttemptAtMs: undefined,
  ...overrides,
});

const setupDefaults = (sdk: ListenerSdk) => {
  mockIsAnonMode = false;
  mockHasSparkToken = true;
  mockUseSelfCustodialWallet.mockReturnValue({
    sdk,
    lastReceivedPaymentId: null,
    isStableBalanceActive: false,
    refreshWallets: mockRefreshWallets,
  });
  mockUseRemoteConfig.mockReturnValue(baseRemoteConfig);
  mockUsePriceConversion.mockReturnValue({
    convertMoneyAmount: (a: { amount: number }) => ({ amount: a.amount }),
  });
  mockPruneExpiredAutoConverts.mockResolvedValue(undefined);
  mockPruneExpiredAutoConvertPairings.mockResolvedValue(undefined);
  mockListPendingAutoConverts.mockResolvedValue([]);
  mockListAutoConvertPairings.mockResolvedValue([]);
  mockMarkAutoConvertPairing.mockResolvedValue(undefined);
  mockFindPendingAutoConvert.mockResolvedValue(undefined);
  mockFindRecentConversionId.mockResolvedValue(undefined);
  mockRecordAutoConvertAttempt.mockResolvedValue(undefined);
  mockRemovePendingAutoConvert.mockResolvedValue(undefined);
  mockWaitForPaymentCompleted.mockResolvedValue(true);
  mockExecuteAutoConvert.mockResolvedValue({ status: AutoConvertStatus.Converted });
  mockRefreshWallets.mockResolvedValue(undefined);
};

describe('useAutoConvertListener — live trigger', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does nothing when there is no lastReceivedPaymentId', async () => {
    const sdk = makeSdk();
    setupDefaults(sdk);

    await renderHook(() => useAutoConvertListener());

    expect(sdk.getPayment).not.toHaveBeenCalled();
  });

  it('runs the full convert pipeline when a pending record matches the received payment', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc1dollar', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1dollar',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    const record = makeRecord({ paymentRequest: 'lnbc1dollar' });
    mockFindPendingAutoConvert.mockResolvedValue(record);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });

    expect(mockRecordAutoConvertAttempt).toHaveBeenCalledWith('lnbc1dollar', expect.any(Number));
    expect(mockWaitForPaymentCompleted).toHaveBeenCalledWith(sdk, 'pid-lnbc1dollar', {
      maxAttempts: baseRemoteConfig.autoConvertPollMaxAttempts,
      intervalMs: baseRemoteConfig.autoConvertPollIntervalMs,
    });
    expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1dollar');
    expect(mockRefreshWallets).toHaveBeenCalledTimes(1);
  });

  it('ignores a received payment while Anon Mode is on', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc1dollar', 5000n) }),
    });
    setupDefaults(sdk);
    mockIsAnonMode = true;
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1dollar',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1dollar' }));

    await renderHook(() => useAutoConvertListener());
    await Promise.resolve();

    expect(sdk.getPayment).not.toHaveBeenCalled();
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('processes the still-unhandled payment once Anon Mode turns off', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc1dollar', 5000n) }),
    });
    setupDefaults(sdk);
    mockIsAnonMode = true;
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1dollar',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1dollar' }));

    const { rerender } = await renderHook(() => useAutoConvertListener());
    await Promise.resolve();
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();

    mockIsAnonMode = false;
    await rerender({});

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  /** The token cannot appear mid-session; flipping it is what proves the hold held a
   *  payment the listener would otherwise have converted. */
  it('holds a received payment on a network with no dollar token', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc1dollar', 5000n) }),
    });
    setupDefaults(sdk);
    mockHasSparkToken = false;
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1dollar',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1dollar' }));

    const { rerender } = await renderHook(() => useAutoConvertListener());
    await Promise.resolve();
    expect(sdk.getPayment).not.toHaveBeenCalled();
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();

    mockHasSparkToken = true;
    await rerender({});

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('does not refresh wallets when the convert outcome is Failed', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockExecuteAutoConvert.mockResolvedValue({ status: AutoConvertStatus.Failed });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
    expect(mockRefreshWallets).not.toHaveBeenCalled();
  });

  it('does not run convert when waitForPaymentCompleted times out', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockWaitForPaymentCompleted.mockResolvedValue(false);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockWaitForPaymentCompleted).toHaveBeenCalled();
    });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('leaves the record pending when the convert outcome is Failed', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockExecuteAutoConvert.mockResolvedValue({ status: AutoConvertStatus.Failed });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
    expect(mockRemovePendingAutoConvert).not.toHaveBeenCalled();
  });

  it('skips when the paid invoice has no pending record', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1bitcoin') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1bitcoin',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(undefined);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockFindPendingAutoConvert).toHaveBeenCalled();
    });

    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('drops the record without running when attempts reached the cap', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(
      makeRecord({ paymentRequest: 'lnbc1', attempts: 3 }),
    );

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1');
    });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('re-reads attempts from storage so concurrent invocations agree on the cap', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
    });
    // Snapshot the listener loaded shows attempts:2 (one below the cap of 3).
    // By the time runAutoConvert reads live storage, a sibling invocation has
    // already stamped, so live attempts:3 — runAutoConvert must evict, not run.
    mockFindPendingAutoConvert
      .mockResolvedValueOnce(makeRecord({ paymentRequest: 'lnbc1', attempts: 2 }))
      .mockResolvedValueOnce(makeRecord({ paymentRequest: 'lnbc1', attempts: 3 }));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1');
    });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('leaves the record pending when Failed so a later trigger retries', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockExecuteAutoConvert.mockResolvedValue({ status: AutoConvertStatus.Failed });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
    expect(mockRemovePendingAutoConvert).not.toHaveBeenCalled();
  });

  it('drops the record silently on AlreadyConverted', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockExecuteAutoConvert.mockResolvedValue({
      status: AutoConvertStatus.AlreadyConverted,
    });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1');
    });
  });

  it('keeps the record on SkippedStableBalanceActive so a later toggle-off retries', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: true,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockExecuteAutoConvert.mockResolvedValue({
      status: AutoConvertStatus.SkippedStableBalanceActive,
    });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
    expect(mockRemovePendingAutoConvert).not.toHaveBeenCalled();
  });

  it('returns without running convert when waitForPaymentCompleted times out', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockWaitForPaymentCompleted.mockResolvedValue(false);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockWaitForPaymentCompleted).toHaveBeenCalled();
    });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
    expect(mockRemovePendingAutoConvert).not.toHaveBeenCalled();
  });

  it('does not bump the attempt counter on poll exhaustion', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockWaitForPaymentCompleted.mockResolvedValue(false);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockWaitForPaymentCompleted).toHaveBeenCalled();
    });
    expect(mockRecordAutoConvertAttempt).not.toHaveBeenCalled();
  });

  it('deduplicates the same paymentId across rerenders', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));

    const { rerender } = await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });

    await rerender({});
    await rerender({});

    expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
  });

  it('passes the remote-configured max attempts / poll options through', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockUseRemoteConfig.mockReturnValue({
      autoConvertMaxAttempts: 5,
      autoConvertPollMaxAttempts: 9,
      autoConvertPollIntervalMs: 1500,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockWaitForPaymentCompleted).toHaveBeenCalled();
    });

    expect(mockWaitForPaymentCompleted).toHaveBeenCalledWith(sdk, 'pid-lnbc1', {
      maxAttempts: 9,
      intervalMs: 1500,
    });
  });

  it('persists a receive→conversion pairing after a successful convert', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1B', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1B',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1B' }));
    mockFindRecentConversionId.mockResolvedValue('conv-pid-B');

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockMarkAutoConvertPairing).toHaveBeenCalledTimes(1);
    });

    expect(mockMarkAutoConvertPairing).toHaveBeenCalledWith({
      receivePaymentId: 'pid-lnbc1B',
      conversionPaymentId: 'conv-pid-B',
      pairedAtMs: expect.any(Number),
    });
  });

  it("excludes already-paired conversions from the executor's amount-tolerance check", async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1B', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1B',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1B' }));
    mockListAutoConvertPairings.mockResolvedValue([
      {
        receivePaymentId: 'pid-lnbc1A',
        conversionPaymentId: 'conv-pid-A',
        pairedAtMs: 100,
      },
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });

    const passedClaimedSet = mockExecuteAutoConvert.mock.calls[0][1]
      .claimedConversionIds as ReadonlySet<string>;
    expect(passedClaimedSet.has('conv-pid-A')).toBe(true);
  });

  it('skips and removes the record when this receive is already paired (replay safety)', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1B', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1B',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1B' }));
    mockListAutoConvertPairings.mockResolvedValue([
      {
        receivePaymentId: 'pid-lnbc1B',
        conversionPaymentId: 'conv-pid-B',
        pairedAtMs: 100,
      },
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1B');
    });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('coerces undefined isStableBalanceActive to false so the executor still runs (boot-window)', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc1boot', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1boot',
      isStableBalanceActive: undefined,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1boot' }));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
    expect(mockExecuteAutoConvert).toHaveBeenCalledWith(
      sdk,
      expect.objectContaining({ isStableBalanceActive: false }),
    );
  });
});

describe('useAutoConvertListener — mount replay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prunes expired records, then processes remaining pending ones', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1pending')],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1pending' })]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
    expect(mockPruneExpiredAutoConverts).toHaveBeenCalledWith(expect.any(Number));
  });

  it('holds the replay while Anon Mode is on and runs it after leaving', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1pending')],
      }),
    });
    setupDefaults(sdk);
    mockIsAnonMode = true;
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1pending' })]);

    const { rerender } = await renderHook(() => useAutoConvertListener());
    await Promise.resolve();
    expect(mockListPendingAutoConverts).not.toHaveBeenCalled();

    mockIsAnonMode = false;
    await rerender({});

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('holds the replay on a network with no dollar token', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1pending')],
      }),
    });
    setupDefaults(sdk);
    mockHasSparkToken = false;
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1pending' })]);

    const { rerender } = await renderHook(() => useAutoConvertListener());
    /** The prune is the replay's first, synchronous step: the pending list is only read
     *  after it resolves, so asserting on that list here would pass either way. */
    expect(mockPruneExpiredAutoConverts).not.toHaveBeenCalled();

    mockHasSparkToken = true;
    await rerender({});

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('re-arms the replay after an Anon interval so every pending record is picked up', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1pending')],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([]);

    const { rerender } = await renderHook(() => useAutoConvertListener());
    await waitFor(() => {
      expect(mockListPendingAutoConverts).toHaveBeenCalledTimes(1);
    });

    mockIsAnonMode = true;
    await rerender({});

    mockIsAnonMode = false;
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1pending' })]);
    await rerender({});

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it("skips a pending record whose Lightning payment isn't in the recent history", async () => {
    const sdk = makeSdk({ listPayments: jest.fn().mockResolvedValue({ payments: [] }) });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1unseen' })]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockListPendingAutoConverts).toHaveBeenCalled();
    });

    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('matches the Lightning payment case-insensitively', async () => {
    // SDK normalisation could return the invoice with different casing than
    // the record persisted; Bolt11 is case-insensitive so the match must be too.
    const recordInvoice = 'lnbc1MIXEDcase';
    const sdkInvoice = 'lnbc1mixedcase';
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [
          {
            id: 'pid-mixed',
            amount: 5000n,
            details: { tag: 'Lightning', inner: { invoice: sdkInvoice } },
          },
        ],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: recordInvoice })]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
  });

  it('stamps an attempt when the matching payment is missing so the cap eventually evicts', async () => {
    const sdk = makeSdk({ listPayments: jest.fn().mockResolvedValue({ payments: [] }) });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({ paymentRequest: 'lnbc1unseen', attempts: 0 }),
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRecordAutoConvertAttempt).toHaveBeenCalledWith('lnbc1unseen', expect.any(Number));
    });
    expect(mockRemovePendingAutoConvert).not.toHaveBeenCalled();
  });

  it('removes the record on the no-payment branch once attempts reach the cap', async () => {
    const sdk = makeSdk({ listPayments: jest.fn().mockResolvedValue({ payments: [] }) });
    setupDefaults(sdk);
    // baseRemoteConfig.autoConvertMaxAttempts === 3; stamp would make it 3, hitting cap.
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({ paymentRequest: 'lnbc1capped', attempts: 2 }),
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1capped');
    });
    expect(mockRecordAutoConvertAttempt).not.toHaveBeenCalled();
  });

  it('skips replay entirely when the pending list is empty', async () => {
    const sdk = makeSdk();
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockListPendingAutoConverts).toHaveBeenCalled();
    });
    expect(sdk.listPayments).not.toHaveBeenCalled();
  });

  it('dedups live and replay racing the same paymentRequest via inFlightInvoicesRef', async () => {
    // Both effects fire on mount; both target the same invoice. Only one
    // convert must run — the second path should see the inFlight ref populated
    // by the first and skip cleanly.
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1') }),
      listPayments: jest.fn().mockResolvedValue({
        payments: [
          {
            id: 'pid-lnbc1',
            amount: 5000n,
            details: { tag: 'Lightning', inner: { invoice: 'lnbc1' } },
          },
        ],
      }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc1' }));
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1' })]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalled();
    });
    // Give any pending replay-path microtasks a chance to flush.
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
  });

  it('processes pending records sequentially via reduce, not in parallel', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [
          {
            id: 'pid-A',
            amount: 5000n,
            details: { tag: 'Lightning', inner: { invoice: 'lnbc1A' } },
          },
          {
            id: 'pid-B',
            amount: 5000n,
            details: { tag: 'Lightning', inner: { invoice: 'lnbc1B' } },
          },
        ],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({ paymentRequest: 'lnbc1A' }),
      makeRecord({ paymentRequest: 'lnbc1B' }),
    ]);

    let resolveFirst!: (value: boolean) => void;
    const firstSettled = new Promise<boolean>((resolve) => {
      resolveFirst = resolve;
    });
    mockWaitForPaymentCompleted
      .mockImplementationOnce(() => firstSettled)
      .mockResolvedValueOnce(true);

    await renderHook(() => useAutoConvertListener());

    // The reduce chain awaits the first record's processing before starting
    // the second; until we resolve the first, the second must not have started.
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    expect(mockWaitForPaymentCompleted).toHaveBeenCalledTimes(1);

    resolveFirst(true);

    await waitFor(() => {
      expect(mockWaitForPaymentCompleted).toHaveBeenCalledTimes(2);
    });
  });

  it('removes the record on SkippedBelowMin without firing the success toast', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [
          {
            id: 'pid-low',
            amount: 100n,
            details: { tag: 'Lightning', inner: { invoice: 'lnbc1low' } },
          },
        ],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc1low' })]);
    mockExecuteAutoConvert.mockResolvedValue({
      status: AutoConvertStatus.SkippedBelowMin,
    });

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc1low');
    });
  });
});

describe('useAutoConvertListener — isRetryableNow gate', () => {
  const FIXED_NOW = 2_000_000_000_000;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('blocks the live-trigger run when lastAttemptAtMs is within the 30s cooldown', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1cool') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1cool',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(
      makeRecord({
        paymentRequest: 'lnbc1cool',
        attempts: 1,
        lastAttemptAtMs: FIXED_NOW - 5_000,
      }),
    );

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockFindPendingAutoConvert).toHaveBeenCalled();
    });
    await Promise.resolve();

    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
    expect(mockRecordAutoConvertAttempt).not.toHaveBeenCalled();
  });

  it('allows the live-trigger run once the 30s cooldown has elapsed', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1past') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1past',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(
      makeRecord({
        paymentRequest: 'lnbc1past',
        attempts: 1,
        lastAttemptAtMs: FIXED_NOW - 35_000,
      }),
    );

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('recovers an orphan record on the live-trigger when lastAttemptAtMs is past the 2-minute timeout', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1orph') }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1orph',
      isStableBalanceActive: false,
    });
    mockFindPendingAutoConvert.mockResolvedValue(
      makeRecord({
        paymentRequest: 'lnbc1orph',
        attempts: 1,
        lastAttemptAtMs: FIXED_NOW - 3 * 60 * 1000,
      }),
    );

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('blocks the mount-replay run when lastAttemptAtMs is within the 30s cooldown', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1replaycool')],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({
        paymentRequest: 'lnbc1replaycool',
        attempts: 1,
        lastAttemptAtMs: FIXED_NOW - 5_000,
      }),
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockListPendingAutoConverts).toHaveBeenCalled();
    });
    await Promise.resolve();

    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('allows the mount-replay run when the 2-minute orphan timeout has elapsed', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc1replayorph')],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({
        paymentRequest: 'lnbc1replayorph',
        attempts: 1,
        lastAttemptAtMs: FIXED_NOW - 3 * 60 * 1000,
      }),
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockExecuteAutoConvert).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useAutoConvertListener — bounded Sets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes processedPaymentIdsRef additions through addBounded with the 200-entry cap', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc1', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-lnbc1',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(undefined);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockAddBounded).toHaveBeenCalledWith(expect.any(Set), 'pid-lnbc1', 200);
    });
  });

  it('routes inFlightInvoicesRef additions through addBounded with the 50-entry cap', async () => {
    const sdk = makeSdk({
      getPayment: jest
        .fn()
        .mockResolvedValue({ payment: makeLightningPayment('lnbc-bounded', 5000n) }),
    });
    setupDefaults(sdk);
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: 'pid-bounded',
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc-bounded' }));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockAddBounded).toHaveBeenCalledWith(expect.any(Set), 'lnbc-bounded', 50);
    });
  });
});

describe('useAutoConvertListener — guards and error reporting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const withReceived = (sdk: ListenerSdk | null, paymentId = 'pid-live') =>
    mockUseSelfCustodialWallet.mockReturnValue({
      sdk,
      lastReceivedPaymentId: paymentId,
      isStableBalanceActive: false,
      refreshWallets: mockRefreshWallets,
    });

  const reportedMessages = () =>
    mockCrashRecordError.mock.calls.map(([err]) => (err as Error).message);

  it('does nothing, live or on replay, until an SDK is connected', async () => {
    setupDefaults(makeSdk());
    withReceived(null);

    await renderHook(() => useAutoConvertListener());
    await Promise.resolve();

    expect(mockListPendingAutoConverts).not.toHaveBeenCalled();
    expect(mockPruneExpiredAutoConverts).not.toHaveBeenCalled();
    expect(mockFindPendingAutoConvert).not.toHaveBeenCalled();
  });

  it('does nothing until a price conversion is available', async () => {
    const sdk = makeSdk();
    setupDefaults(sdk);
    withReceived(sdk);
    mockUsePriceConversion.mockReturnValue({ convertMoneyAmount: undefined });

    await renderHook(() => useAutoConvertListener());
    await Promise.resolve();

    expect(sdk.getPayment).not.toHaveBeenCalled();
    expect(mockListPendingAutoConverts).not.toHaveBeenCalled();
  });

  it('reports a getPayment failure and stops the live run', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockRejectedValue(new Error('getPayment exploded')),
    });
    setupDefaults(sdk);
    withReceived(sdk);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(reportedMessages()).toContain('getPayment exploded');
    });
    expect(sdk.getPayment).toHaveBeenCalledWith({ paymentId: 'pid-live' });
    expect(mockFindPendingAutoConvert).not.toHaveBeenCalled();
  });

  it.each([
    ['the SDK returns no payment', undefined],
    ['the payment has no details', { id: 'pid-live', amount: 5000n }],
    [
      'the payment is not a Lightning payment',
      { id: 'pid-live', amount: 5000n, details: { tag: 'Spark', inner: {} } },
    ],
  ])('stops the live run when %s', async (_label, payment) => {
    const sdk = makeSdk({ getPayment: jest.fn().mockResolvedValue({ payment }) });
    setupDefaults(sdk);
    withReceived(sdk);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(sdk.getPayment).toHaveBeenCalledTimes(1);
    });
    await Promise.resolve();
    expect(mockFindPendingAutoConvert).not.toHaveBeenCalled();
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('handles a received payment id and the mount replay only once across re-renders that rebuild the processor', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc-once') }),
    });
    setupDefaults(sdk);
    withReceived(sdk, 'pid-once');

    const { rerender } = await renderHook(() => useAutoConvertListener());
    await waitFor(() => {
      expect(mockFindPendingAutoConvert).toHaveBeenCalledWith('lnbc-once');
    });
    await waitFor(() => {
      expect(mockListPendingAutoConverts).toHaveBeenCalledTimes(1);
    });

    // A new attempt cap rebuilds processWithInFlightLock, re-running both effects.
    mockUseRemoteConfig.mockReturnValue({
      ...baseRemoteConfig,
      autoConvertMaxAttempts: 9,
    });
    await rerender({});
    await Promise.resolve();

    expect(sdk.getPayment).toHaveBeenCalledTimes(1);
    expect(mockListPendingAutoConverts).toHaveBeenCalledTimes(1);
  });

  it('reports a refreshWallets failure after a successful convert', async () => {
    const sdk = makeSdk({
      getPayment: jest.fn().mockResolvedValue({ payment: makeLightningPayment('lnbc-refresh') }),
    });
    setupDefaults(sdk);
    withReceived(sdk, 'pid-lnbc-refresh');
    mockFindPendingAutoConvert.mockResolvedValue(makeRecord({ paymentRequest: 'lnbc-refresh' }));
    mockRefreshWallets.mockRejectedValue(new Error('refresh exploded'));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(reportedMessages()).toContain('refresh exploded');
    });
    expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc-refresh');
  });

  it('reports a listPayments failure on replay and counts it as a missed attempt', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockRejectedValue(new Error('listPayments exploded')),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([
      makeRecord({ paymentRequest: 'lnbc-replay', attempts: 0 }),
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRecordAutoConvertAttempt).toHaveBeenCalledWith('lnbc-replay', expect.any(Number));
    });
    expect(reportedMessages()).toContain('listPayments exploded');
    expect(sdk.listPayments).toHaveBeenCalledWith({ offset: 0, limit: 50 });
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('drops a replayed record whose paid receive is already paired to a conversion', async () => {
    const sdk = makeSdk({
      listPayments: jest.fn().mockResolvedValue({
        payments: [makeLightningPayment('lnbc-paired')],
      }),
    });
    setupDefaults(sdk);
    mockListPendingAutoConverts.mockResolvedValue([makeRecord({ paymentRequest: 'lnbc-paired' })]);
    mockListAutoConvertPairings.mockResolvedValue([
      { receivePaymentId: 'pid-lnbc-paired', conversionPaymentId: 'conv-1' },
    ]);

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(mockRemovePendingAutoConvert).toHaveBeenCalledWith('lnbc-paired');
    });
    expect(mockWaitForPaymentCompleted).not.toHaveBeenCalled();
    expect(mockExecuteAutoConvert).not.toHaveBeenCalled();
  });

  it('reports a replay that fails outright', async () => {
    const sdk = makeSdk();
    setupDefaults(sdk);
    mockPruneExpiredAutoConverts.mockRejectedValue(new Error('prune exploded'));

    await renderHook(() => useAutoConvertListener());

    await waitFor(() => {
      expect(reportedMessages()).toContain('prune exploded');
    });
    expect(mockListPendingAutoConverts).not.toHaveBeenCalled();
  });
});
