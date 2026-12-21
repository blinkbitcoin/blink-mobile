import { useInvoiceLifecycle } from '@app/screens/receive-bitcoin-screen/hooks/use-invoice-lifecycle';
import {
  Invoice,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { act, renderHook } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockCreatePaymentRequest = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/payment/payment-request', () => ({
  createPaymentRequest: (...args: unknown[]) => mockCreatePaymentRequest(...args),
}));

const mockUseLnUpdateHashPaid = jest.fn();
jest.mock('@app/graphql/ln-update-context', () => ({
  useLnUpdateHashPaid: () => mockUseLnUpdateHashPaid(),
}));

const mockIsSplashShownForHash = jest.fn((_hash: string) => false);
jest.mock('@app/hooks/use-incoming-transaction-splash', () => ({
  ...jest.requireActual('@app/hooks/use-incoming-transaction-splash'),
  useIncomingTransactionSplash: () => ({
    isSplashShownForHash: (hash: string) => mockIsSplashShownForHash(hash),
  }),
}));

const mockUseCountdown = jest.fn();
jest.mock('@app/hooks', () => ({
  useCountdown: (...args: unknown[]) => mockUseCountdown(...args),
}));

const mockHaptic = jest.fn();
jest.mock('react-native-haptic-feedback', () => ({
  trigger: (...args: unknown[]) => mockHaptic(...args),
}));

jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
}));

// prcd must keep a stable identity across renders: useInvoiceLifecycle's
// layout effect recreates the PR whenever prcd changes, so an inline object
// literal per render would loop with the state-updating effects until React
// aborts with "Maximum update depth exceeded".
const stablePrcd = { id: 'test' } as never;

const mockMutations = {
  lnNoAmountInvoiceCreate: jest.fn(),
  lnInvoiceCreate: jest.fn(),
  lnUsdInvoiceCreate: jest.fn(),
  onChainAddressCurrent: jest.fn(),
};

type MockPR = {
  state: string;
  setState: jest.Mock;
  generateRequest: jest.Mock;
  creationData: { id: string };
  info: unknown;
  [key: string]: unknown;
};

const createMockPR = (overrides: Record<string, unknown> = {}): MockPR => {
  const pr: MockPR = {
    state: PaymentRequestState.Idle,
    setState: jest.fn((state: string) => createMockPR({ ...overrides, state })),
    generateRequest: jest.fn(),
    creationData: { id: 'test-prcd' },
    info: undefined,
    ...overrides,
  };
  if (!overrides.generateRequest) {
    pr.generateRequest.mockResolvedValue(pr);
  }
  return pr;
};

describe('useInvoiceLifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLnUpdateHashPaid.mockReturnValue(null);
    mockIsSplashShownForHash.mockReturnValue(false);
    mockUseCountdown.mockReturnValue({ remainingSeconds: 0, isExpired: false });
  });

  it('returns null pr when prcd is null', async () => {
    mockCreatePaymentRequest.mockReturnValue(createMockPR());

    const { result } = await renderHook(() => useInvoiceLifecycle(null, mockMutations as never));

    expect(result.current.pr).toBeNull();
    expect(mockCreatePaymentRequest).not.toHaveBeenCalled();
  });

  it('creates PR from prcd and mutations', async () => {
    const mockPR = createMockPR();
    mockCreatePaymentRequest.mockReturnValue(mockPR);

    const prcd = { id: 'test-prcd' };
    const { result } = await renderHook(() =>
      useInvoiceLifecycle(prcd as never, mockMutations as never),
    );

    expect(mockCreatePaymentRequest).toHaveBeenCalledWith({
      mutations: mockMutations,
      creationData: prcd,
    });
    expect(result.current.pr).toBeDefined();
    await flushEffects();
  });

  it('triggers invoice generation when PR is Idle', async () => {
    const generatedPR = createMockPR({ state: PaymentRequestState.Created });
    const idlePR = createMockPR({
      state: PaymentRequestState.Idle,
      generateRequest: jest.fn().mockResolvedValue(generatedPR),
    });
    mockCreatePaymentRequest.mockReturnValue(idlePR);

    const prcd = { id: 'test-prcd' };
    await renderHook(() => useInvoiceLifecycle(prcd as never, mockMutations as never));

    expect(idlePR.generateRequest).toHaveBeenCalled();
    await flushEffects();
  });

  it('exposes regenerateInvoice callback', async () => {
    mockCreatePaymentRequest.mockReturnValue(createMockPR({ state: PaymentRequestState.Created }));

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    expect(result.current.regenerateInvoice).toBeDefined();
    expect(typeof result.current.regenerateInvoice).toBe('function');
  });

  it('detects payment via hash matching', async () => {
    const mockPR = createMockPR({
      state: PaymentRequestState.Created,
      info: {
        data: {
          invoiceType: Invoice.Lightning,
          paymentHash: 'abc123',
        },
      },
    });
    mockCreatePaymentRequest.mockReturnValue(mockPR);
    mockUseLnUpdateHashPaid.mockReturnValue('abc123');

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockHaptic).toHaveBeenCalledWith('notificationSuccess', {
      ignoreAndroidSystemSettings: true,
    });
  });

  /** One payment, one buzz: the splash plays its own haptic on impact. */
  it('marks the invoice paid without a haptic when the splash showed for it', async () => {
    const paidPR = createMockPR({ state: PaymentRequestState.Paid });
    const mockPR = createMockPR({
      state: PaymentRequestState.Created,
      info: {
        data: {
          invoiceType: Invoice.Lightning,
          paymentHash: 'abc123',
        },
      },
      setState: jest.fn(() => paidPR),
    });
    mockCreatePaymentRequest.mockReturnValue(mockPR);
    mockUseLnUpdateHashPaid.mockReturnValue('abc123');
    mockIsSplashShownForHash.mockReturnValue(true);

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockPR.setState).toHaveBeenCalledWith(PaymentRequestState.Paid);
    expect(mockIsSplashShownForHash).toHaveBeenCalledWith('abc123');
    expect(mockHaptic).not.toHaveBeenCalled();
  });

  it('does not trigger haptic when hash does not match', async () => {
    const mockPR = createMockPR({
      state: PaymentRequestState.Created,
      info: {
        data: {
          invoiceType: Invoice.Lightning,
          paymentHash: 'abc123',
        },
      },
    });
    mockCreatePaymentRequest.mockReturnValue(mockPR);
    mockUseLnUpdateHashPaid.mockReturnValue('different-hash');

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockHaptic).not.toHaveBeenCalled();
  });

  it('exposes expiresInSeconds from countdown', async () => {
    mockCreatePaymentRequest.mockReturnValue(createMockPR({ state: PaymentRequestState.Created }));
    mockUseCountdown.mockReturnValue({ remainingSeconds: 300, isExpired: false });

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    expect(result.current.expiresInSeconds).toBe(300);
  });

  it('moves to Loading while generating and takes the generated request for the same creation data', async () => {
    const creationData = { id: 'shared' };
    const generatedPR = createMockPR({ state: PaymentRequestState.Created, creationData });
    // Held open: the async render would otherwise settle an already-resolved generation first.
    let finishGenerating: (pr: MockPR) => void = () => {};
    const idlePR = createMockPR({
      creationData,
      generateRequest: jest.fn(
        () =>
          new Promise<MockPR>((resolve) => {
            finishGenerating = resolve;
          }),
      ),
    });
    mockCreatePaymentRequest.mockReturnValue(idlePR);

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    expect(idlePR.setState).toHaveBeenCalledWith(PaymentRequestState.Loading);
    expect(result.current.pr?.state).toBe(PaymentRequestState.Loading);

    await act(async () => {
      finishGenerating(generatedPR);
    });
    await flushEffects();

    expect(result.current.pr).toBe(generatedPR);
  });

  it('ignores a generated request whose creation data is no longer current', async () => {
    const generatedPR = createMockPR({
      state: PaymentRequestState.Created,
      creationData: { id: 'stale' },
    });
    const idlePR = createMockPR({
      creationData: { id: 'current' },
      generateRequest: jest.fn().mockResolvedValue(generatedPR),
    });
    mockCreatePaymentRequest.mockReturnValue(idlePR);

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    await flushEffects();

    expect(result.current.pr).not.toBe(generatedPR);
    expect(result.current.pr?.state).toBe(PaymentRequestState.Loading);
  });

  it('regenerateInvoice sets the request back to Idle so it is generated again', async () => {
    const creationData = { id: 'shared' };
    const regeneratedPR = createMockPR({
      state: PaymentRequestState.Created,
      creationData,
    });
    const idleAgainPR = createMockPR({
      creationData,
      generateRequest: jest.fn().mockResolvedValue(regeneratedPR),
    });
    const generatedPR = createMockPR({
      state: PaymentRequestState.Created,
      creationData,
      setState: jest.fn(() => idleAgainPR),
    });
    const idlePR = createMockPR({
      creationData,
      generateRequest: jest.fn().mockResolvedValue(generatedPR),
    });
    mockCreatePaymentRequest.mockReturnValue(idlePR);

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );
    await flushEffects();
    expect(result.current.pr).toBe(generatedPR);

    await act(() => {
      result.current.regenerateInvoice();
    });
    await flushEffects();

    expect(generatedPR.setState).toHaveBeenCalledWith(PaymentRequestState.Idle);
    expect(idleAgainPR.generateRequest).toHaveBeenCalledTimes(1);
    expect(result.current.pr).toBe(regeneratedPR);
  });

  it('regenerateInvoice does nothing while there is no request', async () => {
    const { result } = await renderHook(() => useInvoiceLifecycle(null, mockMutations as never));

    await act(() => {
      result.current.regenerateInvoice();
    });

    expect(result.current.pr).toBeNull();
  });

  it('marks the request Paid when the paid hash matches', async () => {
    const createdPR = createMockPR({
      state: PaymentRequestState.Created,
      info: { data: { invoiceType: Invoice.Lightning, paymentHash: 'abc123' } },
    });
    mockCreatePaymentRequest.mockReturnValue(createdPR);
    mockUseLnUpdateHashPaid.mockReturnValue('abc123');

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    expect(createdPR.setState).toHaveBeenCalledWith(PaymentRequestState.Paid);
    expect(result.current.pr?.state).toBe(PaymentRequestState.Paid);
  });

  it('does not mark a request that is not Created as Paid', async () => {
    const loadingPR = createMockPR({
      state: PaymentRequestState.Loading,
      info: { data: { invoiceType: Invoice.Lightning, paymentHash: 'abc123' } },
    });
    mockCreatePaymentRequest.mockReturnValue(loadingPR);
    mockUseLnUpdateHashPaid.mockReturnValue('abc123');

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(loadingPR.setState).not.toHaveBeenCalled();
    expect(mockHaptic).not.toHaveBeenCalled();
  });

  it('does not mark a non lightning request as Paid', async () => {
    const onchainPR = createMockPR({
      state: PaymentRequestState.Created,
      info: { data: { invoiceType: Invoice.OnChain, address: 'bc1q' } },
    });
    mockCreatePaymentRequest.mockReturnValue(onchainPR);
    mockUseLnUpdateHashPaid.mockReturnValue(undefined);

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(onchainPR.setState).not.toHaveBeenCalled();
    expect(mockHaptic).not.toHaveBeenCalled();
  });

  it('counts down to the expiry of a lightning invoice', async () => {
    const expiresAt = new Date('2030-01-01T00:00:00Z');
    mockCreatePaymentRequest.mockReturnValue(
      createMockPR({
        state: PaymentRequestState.Created,
        info: { data: { invoiceType: Invoice.Lightning, paymentHash: 'h', expiresAt } },
      }),
    );

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockUseCountdown).toHaveBeenLastCalledWith(expiresAt);
  });

  it('does not count down for a lightning invoice without expiry', async () => {
    mockCreatePaymentRequest.mockReturnValue(
      createMockPR({
        state: PaymentRequestState.Created,
        info: { data: { invoiceType: Invoice.Lightning, paymentHash: 'h' } },
      }),
    );

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockUseCountdown).toHaveBeenLastCalledWith(null);
  });

  it('does not count down for a paycode', async () => {
    mockCreatePaymentRequest.mockReturnValue(
      createMockPR({
        state: PaymentRequestState.Created,
        info: { data: { invoiceType: Invoice.PayCode, username: 'u' } },
      }),
    );

    await renderHook(() => useInvoiceLifecycle(stablePrcd, mockMutations as never));

    expect(mockUseCountdown).toHaveBeenLastCalledWith(null);
  });

  it('marks the request Expired when the countdown runs out', async () => {
    const createdPR = createMockPR({ state: PaymentRequestState.Created });
    mockCreatePaymentRequest.mockReturnValue(createdPR);
    mockUseCountdown.mockReturnValue({ remainingSeconds: 0, isExpired: true });

    const { result } = await renderHook(() =>
      useInvoiceLifecycle(stablePrcd, mockMutations as never),
    );

    expect(createdPR.setState).toHaveBeenCalledWith(PaymentRequestState.Expired);
    expect(result.current.pr?.state).toBe(PaymentRequestState.Expired);
  });

  it('stays without a request when the countdown reports expired before one exists', async () => {
    mockUseCountdown.mockReturnValue({ remainingSeconds: 0, isExpired: true });

    const { result } = await renderHook(() => useInvoiceLifecycle(null, mockMutations as never));

    expect(result.current.pr).toBeNull();
  });
});
