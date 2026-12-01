import { WalletCurrency } from '@app/graphql/generated';
import { usePaymentRequest } from '@app/screens/receive-bitcoin-screen/hooks/use-payment-request';
import {
  Invoice,
  type InvoiceType,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { act, renderHook, renderHook as renderHookSync } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockConvertMoneyAmount = jest.fn((amount: { amount: number; currency: string }) => amount);

const mockWallets = {
  defaultWallet: { id: 'btc-id', balance: 50000, walletCurrency: WalletCurrency.Btc },
  bitcoinWallet: { id: 'btc-id', balance: 50000, walletCurrency: WalletCurrency.Btc },
  usdWallet: { id: 'usd-id', balance: 100, walletCurrency: WalletCurrency.Usd },
  username: 'testuser',
  posUrl: 'https://pay.blink.sv',
  lnAddressHostname: 'blink.sv',
  convertMoneyAmount: mockConvertMoneyAmount,
  network: 'mainnet',
  feesInformation: undefined,
};

const mockUseWalletResolution = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/hooks/use-wallet-resolution', () => ({
  useWalletResolution: () => mockUseWalletResolution(),
}));

// The mutation functions must keep a stable identity across renders: they
// feed the `mutations` useMemo in usePaymentRequest, and a fresh jest.fn()
// per render would re-trigger useInvoiceLifecycle's layout effect on every
// render, looping until React aborts with "Maximum update depth exceeded".
const mockLnInvoiceCreate = jest.fn();
const mockLnNoAmountInvoiceCreate = jest.fn();
const mockLnUsdInvoiceCreate = jest.fn();
const mockOnChainAddressCurrent = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  useLnInvoiceCreateMutation: () => [mockLnInvoiceCreate],
  useLnNoAmountInvoiceCreateMutation: () => [mockLnNoAmountInvoiceCreate],
  useLnUsdInvoiceCreateMutation: () => [mockLnUsdInvoiceCreate],
  useOnChainAddressCurrentMutation: () => [mockOnChainAddressCurrent],
}));

const mockUseLnUpdateHashPaid = jest.fn();
jest.mock('@app/graphql/ln-update-context', () => ({
  useLnUpdateHashPaid: () => mockUseLnUpdateHashPaid(),
}));

const mockUseDollarBalanceRestricted = jest.fn(() => false);
jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceRestricted: () => mockUseDollarBalanceRestricted(),
  useDollarBalanceGate: () => ({
    isGated: mockUseDollarBalanceRestricted(),
    isRegionPending: false,
  }),
  useDollarBalanceGated: () => mockUseDollarBalanceRestricted(),
}));

const mockUseDeviceLocation = jest.fn(
  (): { countryCode: string | undefined; loading: boolean } => ({
    countryCode: 'SV',
    loading: false,
  }),
);
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => mockUseDeviceLocation(),
}));

const mockUseCountdown = jest.fn();
jest.mock('@app/hooks', () => ({
  useCountdown: (...args: readonly (Date | null)[]) => mockUseCountdown(...args),
}));

const mockCreatePaymentRequestCreationData = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/payment/payment-request-creation-data', () => ({
  createPaymentRequestCreationData: (...args: readonly Record<string, unknown>[]) =>
    mockCreatePaymentRequestCreationData(...args),
}));

const mockCreatePaymentRequest = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/payment/payment-request', () => ({
  createPaymentRequest: (...args: readonly Record<string, unknown>[]) =>
    mockCreatePaymentRequest(...args),
}));

jest.mock('react-native-haptic-feedback', () => ({
  trigger: jest.fn(),
}));

const createFullMockPRCD = () => ({
  type: Invoice.PayCode,
  receivingWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
  canUsePaycode: true,
  canSetAmount: true,
  canSetMemo: true,
  canSetExpirationTime: true,
  canSetReceivingWalletDescriptor: true,
  username: 'testuser',
  convertMoneyAmount: mockConvertMoneyAmount,
  setType: jest.fn(),
  setAmount: jest.fn(),
  setMemo: jest.fn(),
  setReceivingWalletDescriptor: jest.fn(),
  setExpirationTime: jest.fn(),
  setUsername: jest.fn(),
  setConvertMoneyAmount: jest.fn(),
  setDefaultWalletDescriptor: jest.fn(),
  setBitcoinWalletDescriptor: jest.fn(),
  defaultWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
  bitcoinWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
  posUrl: 'https://pay.blink.sv',
  lnAddressHostname: 'blink.sv',
  network: 'mainnet',
  expirationTime: 1440,
});

type MockPR = {
  state: string;
  info: undefined;
  creationData: ReturnType<typeof createFullMockPRCD>;
  setState: jest.Mock;
  generateRequest: jest.Mock;
};

const setupMocksWithPR = () => {
  const mockPRCD = createFullMockPRCD();
  mockCreatePaymentRequestCreationData.mockReturnValue(mockPRCD);

  const setStateFn = jest.fn();
  const generateRequestFn = jest.fn();

  const mockPR: MockPR = {
    state: PaymentRequestState.Idle,
    info: undefined,
    creationData: mockPRCD,
    setState: setStateFn,
    generateRequest: generateRequestFn,
  };

  setStateFn.mockImplementation((state: string) => ({
    state,
    info: undefined,
    creationData: mockPRCD,
    setState: setStateFn,
    generateRequest: generateRequestFn,
  }));

  generateRequestFn.mockResolvedValue({
    state: PaymentRequestState.Created,
    creationData: mockPRCD,
    info: undefined,
    setState: jest.fn(),
    generateRequest: jest.fn(),
  });

  mockCreatePaymentRequest.mockReturnValue(mockPR);
  mockUseWalletResolution.mockReturnValue(mockWallets);

  return { mockPRCD, mockPR };
};

describe('usePaymentRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseWalletResolution.mockReturnValue(null);
    mockUseLnUpdateHashPaid.mockReturnValue(null);
    mockUseCountdown.mockReturnValue({ remainingSeconds: null, isExpired: false });
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'SV', loading: false });
  });

  it('returns null when wallet resolution is null', async () => {
    mockUseWalletResolution.mockReturnValue(null);

    const { result } = await renderHook(() => usePaymentRequest());

    expect(result.current).toBeNull();
  });

  it('creates PRCD with PayCode for BTC default wallet with username', async () => {
    setupMocksWithPR();

    await renderHook(() => usePaymentRequest());

    // Settle generateRequest's async setPR inside act()
    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({ type: Invoice.PayCode }),
    );
  });

  it('creates PRCD with Lightning for wallet without username', async () => {
    const walletsNoUsername = { ...mockWallets, username: null };
    const mockPRCD = {
      ...createFullMockPRCD(),
      type: Invoice.Lightning,
      canUsePaycode: false,
    };
    mockCreatePaymentRequestCreationData.mockReturnValue(mockPRCD);
    mockCreatePaymentRequest.mockReturnValue({
      state: PaymentRequestState.Idle,
      creationData: mockPRCD,
      setState: jest.fn().mockReturnValue({
        state: PaymentRequestState.Loading,
        creationData: mockPRCD,
        setState: jest.fn(),
        generateRequest: jest.fn(),
      }),
      generateRequest: jest.fn().mockResolvedValue({
        state: PaymentRequestState.Created,
        creationData: mockPRCD,
      }),
    });
    mockUseWalletResolution.mockReturnValue(walletsNoUsername);

    await renderHook(() => usePaymentRequest());

    // Settle generateRequest's async setPR inside act()
    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({ type: Invoice.Lightning }),
    );
  });

  it('creates PRCD with Lightning for USD default wallet even with username', async () => {
    const walletsUsdDefault = {
      ...mockWallets,
      defaultWallet: { id: 'usd-id', balance: 100, walletCurrency: WalletCurrency.Usd },
    };
    const mockPRCD = { ...createFullMockPRCD(), type: Invoice.Lightning };
    mockCreatePaymentRequestCreationData.mockReturnValue(mockPRCD);
    mockCreatePaymentRequest.mockReturnValue({
      state: PaymentRequestState.Idle,
      creationData: mockPRCD,
      setState: jest.fn().mockReturnValue({
        state: PaymentRequestState.Loading,
        creationData: mockPRCD,
        setState: jest.fn(),
        generateRequest: jest.fn(),
      }),
      generateRequest: jest.fn().mockResolvedValue({
        state: PaymentRequestState.Created,
        creationData: mockPRCD,
      }),
    });
    mockUseWalletResolution.mockReturnValue(walletsUsdDefault);

    await renderHook(() => usePaymentRequest());

    // Settle generateRequest's async setPR inside act()
    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({ type: Invoice.Lightning }),
    );
  });

  it('uses default expiration time for BTC wallet', async () => {
    setupMocksWithPR();

    await renderHook(() => usePaymentRequest());

    // Settle generateRequest's async setPR inside act()
    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({ expirationTime: 1440 }),
    );
  });

  it('forces the bitcoin wallet as default when stablesats is restricted', async () => {
    setupMocksWithPR();
    mockUseDollarBalanceRestricted.mockReturnValue(true);
    mockUseWalletResolution.mockReturnValue({
      ...mockWallets,
      defaultWallet: { id: 'usd-id', balance: 100, walletCurrency: WalletCurrency.Usd },
    });

    await renderHook(() => usePaymentRequest());

    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
      }),
    );
  });

  it('defers invoice creation until country detection settles', async () => {
    setupMocksWithPR();
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'SV', loading: true });

    await renderHook(() => usePaymentRequest());

    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).not.toHaveBeenCalled();
  });

  /** The restriction reads false while the region is unresolved, so the pending hold is
   *  the only thing standing between a restricted user and a dollar request issued on a
   *  cold start straight into the receive screen. */
  it('issues no dollar request while the region is pending, then falls back to bitcoin once it resolves restricted', async () => {
    setupMocksWithPR();
    mockUseWalletResolution.mockReturnValue({
      ...mockWallets,
      defaultWallet: { id: 'usd-id', balance: 100, walletCurrency: WalletCurrency.Usd },
    });
    mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });
    mockUseDollarBalanceRestricted.mockReturnValue(false);

    const { rerender } = await renderHook(() => usePaymentRequest());

    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).not.toHaveBeenCalled();

    mockUseDeviceLocation.mockReturnValue({ countryCode: 'HK', loading: false });
    mockUseDollarBalanceRestricted.mockReturnValue(true);
    await rerender({});

    await flushEffects();

    expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
      }),
    );
  });

  describe('once the creation data exists', () => {
    type MockPRCD = Omit<
      ReturnType<typeof createFullMockPRCD>,
      'type' | 'receivingWalletDescriptor'
    > & {
      type: InvoiceType;
      receivingWalletDescriptor: { currency: WalletCurrency; id: string };
    };

    // setUsername answers with the same creation data, as the real one does when the
    // username is unchanged (see "re-applies the username" below)
    const makePRCD = (overrides: Partial<MockPRCD> = {}): MockPRCD => {
      const prcd: MockPRCD = { ...createFullMockPRCD(), ...overrides };
      prcd.setUsername = jest.fn(() => prcd);
      return prcd;
    };

    // A request that is already Created keeps useInvoiceLifecycle idle, so each test
    // only sees the creation data changes it drives.
    const createdPR = {
      state: PaymentRequestState.Created,
      info: undefined,
      setState: jest.fn(),
      generateRequest: jest.fn(),
    };

    const renderWith = async (initial: MockPRCD, wallets: unknown = mockWallets) => {
      mockCreatePaymentRequestCreationData.mockReturnValue(initial);
      mockCreatePaymentRequest.mockReturnValue(createdPR);
      mockUseWalletResolution.mockReturnValue(wallets);
      return renderHookSync(() => usePaymentRequest());
    };

    it('merges the creation data, the request and the wallet details', async () => {
      const prcd = makePRCD();
      const { result } = await renderWith(prcd);

      expect(result.current).toEqual(
        expect.objectContaining({
          type: Invoice.PayCode,
          username: 'testuser',
          state: PaymentRequestState.Created,
          pr: createdPR,
          memoChangeText: null,
          feesInformation: undefined,
          btcWalletId: 'btc-id',
          usdWalletId: 'usd-id',
          lnAddressHostname: 'blink.sv',
        }),
      );
      expect(mockCreatePaymentRequest).toHaveBeenCalledWith({
        creationData: prcd,
        mutations: {
          lnNoAmountInvoiceCreate: mockLnNoAmountInvoiceCreate,
          lnUsdInvoiceCreate: mockLnUsdInvoiceCreate,
          lnInvoiceCreate: mockLnInvoiceCreate,
          onChainAddressCurrent: mockOnChainAddressCurrent,
        },
      });
    });

    it('passes the wallets and defaults into the creation data', async () => {
      await renderWith(makePRCD());

      expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledTimes(1);
      expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith({
        type: Invoice.PayCode,
        defaultWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
        bitcoinWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-id' },
        convertMoneyAmount: mockConvertMoneyAmount,
        username: 'testuser',
        posUrl: 'https://pay.blink.sv',
        lnAddressHostname: 'blink.sv',
        network: 'mainnet',
        expirationTime: 1440,
      });
    });

    it('uses a five minute expiration and no username for a USD default wallet without username', async () => {
      await renderWith(makePRCD({ username: undefined as never }), {
        ...mockWallets,
        username: '',
        defaultWallet: { id: 'usd-id', balance: 100, walletCurrency: WalletCurrency.Usd },
      });

      expect(mockCreatePaymentRequestCreationData).toHaveBeenCalledWith(
        expect.objectContaining({
          type: Invoice.Lightning,
          username: undefined,
          expirationTime: 5,
          defaultWalletDescriptor: { currency: WalletCurrency.Usd, id: 'usd-id' },
        }),
      );
    });

    it('does not create the creation data without a converter', async () => {
      const { result } = await renderWith(makePRCD(), {
        ...mockWallets,
        convertMoneyAmount: undefined,
      });

      expect(result.current).toBeNull();
      expect(mockCreatePaymentRequestCreationData).not.toHaveBeenCalled();
    });

    it('does not create the creation data without a default or bitcoin wallet', async () => {
      const { result: noDefault } = await renderWith(makePRCD(), {
        ...mockWallets,
        defaultWallet: undefined,
      });
      const { result: noBitcoin } = await renderWith(makePRCD(), {
        ...mockWallets,
        bitcoinWallet: undefined,
      });

      expect(noDefault.current).toBeNull();
      expect(noBitcoin.current).toBeNull();
      expect(mockCreatePaymentRequestCreationData).not.toHaveBeenCalled();
    });

    it('falls back to empty wallet details when the wallets go away', async () => {
      const { result, rerender } = await renderWith(makePRCD());

      mockUseWalletResolution.mockReturnValue(null);
      await rerender({});

      expect(result.current).toEqual(
        expect.objectContaining({
          feesInformation: undefined,
          btcWalletId: undefined,
          usdWalletId: undefined,
          lnAddressHostname: '',
        }),
      );
    });

    it('keeps the username it was created with, without rebuilding the creation data', async () => {
      const prcd = makePRCD();
      const { result } = await renderWith(prcd);

      // the creation data already carries the account username, so it is not set again
      expect(prcd.setUsername).not.toHaveBeenCalled();
      expect(result.current?.username).toBe('testuser');
    });

    it('follows a username that changes after creation', async () => {
      const renamed = makePRCD({ username: 'renamed' });
      const prcd = makePRCD();
      prcd.setUsername.mockReturnValue(renamed);

      const { result } = await renderWith(prcd, { ...mockWallets, username: 'renamed' });

      expect(prcd.setUsername).toHaveBeenCalledWith('renamed');
      expect(result.current?.username).toBe('renamed');
    });

    it('setType replaces the creation data with the new type', async () => {
      const lightning = makePRCD({ type: Invoice.Lightning });
      const prcd = makePRCD();
      prcd.setType.mockReturnValue(lightning);
      const { result } = await renderWith(prcd);

      await act(() => {
        result.current?.setType(Invoice.Lightning);
      });

      expect(prcd.setType).toHaveBeenCalledWith(Invoice.Lightning);
      expect(result.current?.type).toBe(Invoice.Lightning);
    });

    it('setMemo applies the typed memo text, or an empty memo when none was typed', async () => {
      const withEmpty = makePRCD({ memo: '' } as Partial<MockPRCD>);
      const withText = makePRCD({ memo: 'for pizza' } as Partial<MockPRCD>);
      const prcd = makePRCD();
      prcd.setMemo.mockReturnValue(withEmpty);
      withEmpty.setMemo.mockReturnValue(withText);
      const { result } = await renderWith(prcd);

      await act(() => {
        result.current?.setMemo();
      });
      expect(prcd.setMemo).toHaveBeenCalledWith('');

      await act(() => {
        result.current?.setMemoChangeText('for pizza');
      });
      expect(result.current?.memoChangeText).toBe('for pizza');

      await act(() => {
        result.current?.setMemo();
      });
      expect(withEmpty.setMemo).toHaveBeenCalledWith('for pizza');
      expect(result.current).toEqual(expect.objectContaining({ memo: 'for pizza' }));
    });

    it('setAmount applies the amount to the creation data', async () => {
      const amount = { amount: 100, currency: WalletCurrency.Btc, currencyCode: 'BTC' };
      const withAmount = makePRCD({ unitOfAccountAmount: amount } as Partial<MockPRCD>);
      const prcd = makePRCD();
      prcd.setAmount.mockReturnValue(withAmount);
      const { result } = await renderWith(prcd);

      await act(() => {
        result.current?.setAmount(amount);
      });

      expect(prcd.setAmount).toHaveBeenCalledWith(amount);
      expect(result.current).toEqual(expect.objectContaining({ unitOfAccountAmount: amount }));
    });

    it('leaves the creation data alone when memo, amount or expiration cannot be set', async () => {
      const prcd = makePRCD({
        setMemo: undefined,
        setAmount: undefined,
        setExpirationTime: undefined,
      } as unknown as Partial<MockPRCD>);
      const { result } = await renderWith(prcd);
      const before = result.current;

      await act(() => {
        result.current?.setMemo();
        result.current?.setAmount({
          amount: 1,
          currency: WalletCurrency.Btc,
          currencyCode: 'BTC',
        });
        result.current?.setExpirationTime(10);
      });

      expect(result.current?.expirationTime).toBe(1440);
      expect(result.current).toBe(before);
    });

    it('setExpirationTime applies the expiration time', async () => {
      const prcd = makePRCD();
      prcd.setExpirationTime.mockReturnValue(makePRCD({ expirationTime: 30 }));
      const { result } = await renderWith(prcd);

      await act(() => {
        result.current?.setExpirationTime(30);
      });

      expect(prcd.setExpirationTime).toHaveBeenCalledWith(30);
      expect(result.current?.expirationTime).toBe(30);
    });

    describe('switchReceivingWallet', () => {
      const btc = { currency: WalletCurrency.Btc, id: 'btc-id' };
      const usd = { currency: WalletCurrency.Usd, id: 'usd-id' };

      it('remembers the expiration time chosen for each wallet', async () => {
        const p0 = makePRCD({ type: Invoice.Lightning });
        const p1 = makePRCD({ type: Invoice.Lightning, expirationTime: 30 });
        p0.setExpirationTime.mockReturnValue(p1);

        const u1 = makePRCD({ type: Invoice.Lightning, expirationTime: 30 });
        const w1 = makePRCD({ receivingWalletDescriptor: usd, expirationTime: 30 });
        const f1 = makePRCD({ receivingWalletDescriptor: usd, expirationTime: 5 });
        p1.setType.mockReturnValue(u1);
        u1.setReceivingWalletDescriptor.mockReturnValue(w1);
        w1.setExpirationTime.mockReturnValue(f1);

        const u2 = makePRCD({ receivingWalletDescriptor: usd, expirationTime: 5 });
        const w2 = makePRCD({ receivingWalletDescriptor: btc, expirationTime: 5 });
        const f2 = makePRCD({ receivingWalletDescriptor: btc, expirationTime: 30 });
        f1.setType.mockReturnValue(u2);
        u2.setReceivingWalletDescriptor.mockReturnValue(w2);
        w2.setExpirationTime.mockReturnValue(f2);

        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.setExpirationTime(30);
        });
        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Usd);
        });

        expect(p1.setType).toHaveBeenCalledWith(Invoice.Lightning);
        expect(u1.setReceivingWalletDescriptor).toHaveBeenCalledWith(usd);
        // the USD wallet has not been given an expiration yet, so it gets its default
        expect(w1.setExpirationTime).toHaveBeenCalledWith(5);
        expect(result.current?.receivingWalletDescriptor).toEqual(usd);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Btc);
        });

        expect(u2.setReceivingWalletDescriptor).toHaveBeenCalledWith(btc);
        expect(w2.setExpirationTime).toHaveBeenCalledWith(30);
        expect(result.current?.expirationTime).toBe(30);
      });

      it('does not overwrite the remembered expiration when switching to the same wallet', async () => {
        const p0 = makePRCD({ type: Invoice.Lightning });
        const u1 = makePRCD({ expirationTime: 99 });
        const w1 = makePRCD();
        const f1 = makePRCD({ expirationTime: 1440 });
        p0.setType.mockReturnValue(u1);
        u1.setReceivingWalletDescriptor.mockReturnValue(w1);
        w1.setExpirationTime.mockReturnValue(f1);

        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Btc);
        });

        expect(w1.setExpirationTime).toHaveBeenCalledWith(1440);
        expect(result.current?.expirationTime).toBe(1440);
      });

      it('does not remember anything when the type has no expiration', async () => {
        const p0 = makePRCD({ type: Invoice.Lightning });
        const u1 = makePRCD({ type: Invoice.OnChain, expirationTime: undefined as never });
        const w1 = makePRCD({ receivingWalletDescriptor: usd });
        const f1 = makePRCD({ receivingWalletDescriptor: usd, expirationTime: 5 });
        p0.setType.mockReturnValue(u1);
        u1.setReceivingWalletDescriptor.mockReturnValue(w1);
        w1.setExpirationTime.mockReturnValue(f1);

        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.OnChain, WalletCurrency.Usd);
        });

        expect(w1.setExpirationTime).toHaveBeenCalledWith(5);
        expect(result.current?.receivingWalletDescriptor).toEqual(usd);
      });

      it('does nothing when the receiving wallet cannot be changed', async () => {
        const p0 = makePRCD({
          setReceivingWalletDescriptor: undefined,
        } as unknown as Partial<MockPRCD>);
        const { result } = await renderWith(p0);
        const before = result.current;

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Usd);
        });

        expect(p0.setType).not.toHaveBeenCalled();
        expect(result.current).toBe(before);
      });

      it('only switches the type when the new type cannot change wallet', async () => {
        const p0 = makePRCD();
        const paycode = makePRCD({
          type: Invoice.PayCode,
          setReceivingWalletDescriptor: undefined,
        } as unknown as Partial<MockPRCD>);
        p0.setType.mockReturnValue(paycode);
        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.PayCode, WalletCurrency.Usd);
        });

        expect(p0.setType).toHaveBeenCalledWith(Invoice.PayCode);
        expect(result.current?.setReceivingWalletDescriptor).toBeUndefined();
        expect(result.current?.type).toBe(Invoice.PayCode);
      });

      it('only switches the type when the wallet does not exist', async () => {
        const p0 = makePRCD();
        const u1 = makePRCD({ type: Invoice.Lightning });
        p0.setType.mockReturnValue(u1);
        const { result } = await renderWith(p0, { ...mockWallets, usdWallet: undefined });

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Usd);
        });

        expect(u1.setReceivingWalletDescriptor).not.toHaveBeenCalled();
        expect(result.current?.type).toBe(Invoice.Lightning);
        expect(result.current?.usdWalletId).toBeUndefined();
      });

      it('keeps the switched wallet when its expiration cannot be set', async () => {
        const p0 = makePRCD();
        const u1 = makePRCD({ type: Invoice.OnChain });
        const w1 = makePRCD({
          type: Invoice.OnChain,
          receivingWalletDescriptor: usd,
          setExpirationTime: undefined,
        } as unknown as Partial<MockPRCD>);
        p0.setType.mockReturnValue(u1);
        u1.setReceivingWalletDescriptor.mockReturnValue(w1);
        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.OnChain, WalletCurrency.Usd);
        });

        expect(result.current?.receivingWalletDescriptor).toEqual(usd);
        expect(result.current?.type).toBe(Invoice.OnChain);
      });

      it('keeps the type switch when changing the wallet returns nothing', async () => {
        const p0 = makePRCD();
        const u1 = makePRCD({ type: Invoice.Lightning });
        u1.setReceivingWalletDescriptor.mockReturnValue(undefined);
        p0.setType.mockReturnValue(u1);
        const { result } = await renderWith(p0);

        await act(() => {
          result.current?.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Usd);
        });

        expect(u1.setReceivingWalletDescriptor).toHaveBeenCalledWith(usd);
        expect(result.current?.type).toBe(Invoice.Lightning);
      });
    });

    it('keeps no creation data when an update clears it', async () => {
      const prcd = makePRCD();
      prcd.setType.mockReturnValue(null);
      const { result } = await renderWith(prcd);
      const callbacks = result.current;
      if (!callbacks) throw new Error('expected creation data before clearing it');

      // without wallets the creation data is not rebuilt once it is gone
      mockUseWalletResolution.mockReturnValue(null);
      await act(() => {
        callbacks.setType(Invoice.Lightning);
      });
      expect(result.current).toBeNull();

      await act(() => {
        callbacks.setType(Invoice.OnChain);
        callbacks.setMemo();
        callbacks.setAmount({
          amount: 1,
          currency: WalletCurrency.Btc,
          currencyCode: 'BTC',
        });
        callbacks.setExpirationTime(10);
        callbacks.switchReceivingWallet(Invoice.Lightning, WalletCurrency.Usd);
      });

      expect(result.current).toBeNull();
      expect(prcd.setType).toHaveBeenCalledTimes(1);
    });
  });
});
