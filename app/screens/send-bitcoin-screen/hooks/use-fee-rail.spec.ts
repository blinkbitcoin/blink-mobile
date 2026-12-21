import { WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  useCustodialFeeRail,
  useSelfCustodialFeeRail,
} from '@app/screens/send-bitcoin-screen/hooks/use-fee-rail';
import { SdkFeeError } from '@app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tiers';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { renderHook } from '@testing-library/react-native';

const mockUseOnchainFeeTiers = jest.fn();
const mockUseCustodialOnchainFeeTiers = jest.fn();
let mockSdk: unknown;

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ sdk: mockSdk }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: jest.requireActual('@app/i18n/i18n-util').i18nObject('en'),
  }),
}));

jest.mock('@app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tiers', () => ({
  ...jest.requireActual('@app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tiers'),
  useOnchainFeeTiers: (...args: unknown[]) => mockUseOnchainFeeTiers(...args),
}));

jest.mock('@app/screens/send-bitcoin-screen/hooks/use-custodial-onchain-fee-tiers', () => ({
  useCustodialOnchainFeeTiers: (...args: unknown[]) => mockUseCustodialOnchainFeeTiers(...args),
}));

const TIERS = { fast: { amount: 10 } } as never;
const FEE_QUOTE = { kind: 'quote' } as never;
const QUOTE = jest.fn();

const paymentDetail = (overrides: Record<string, unknown> = {}) =>
  ({
    destination: 'bc1qaddress',
    sendingWalletDescriptor: { id: 'btc-wallet', currency: WalletCurrency.Btc },
    settlementAmount: { amount: 5000, currency: WalletCurrency.Btc },
    feeQuote: FEE_QUOTE,
    ...overrides,
  }) as unknown as PaymentDetail<WalletCurrency>;

describe('useSelfCustodialFeeRail', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSdk = { id: 'sdk' };
    mockUseOnchainFeeTiers.mockReturnValue({
      tiers: TIERS,
      error: null,
      failures: 0,
      hasQuote: true,
      isQuoting: false,
      quote: QUOTE,
    });
  });

  it('quotes the destination and settlement amount through the sdk while active', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: true }),
    );

    expect(mockUseOnchainFeeTiers).toHaveBeenCalledWith({
      sdk: { id: 'sdk' },
      address: 'bc1qaddress',
      amountSats: 5000,
      isFeeIncluded: false,
    });
    // The sdk has no self-payment check, and quotes only through quote(), on Next.
    expect(result.current).toEqual({
      tiers: TIERS,
      errorMessage: undefined,
      isSelfPayment: false,
      isAmountTooLow: false,
      sdkError: null,
      sdkFailures: 0,
      hasQuote: true,
      isQuoting: false,
      quote: QUOTE,
    });
  });

  it('passes no address or amount while inactive', async () => {
    await renderHook(() =>
      useSelfCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: false }),
    );

    expect(mockUseOnchainFeeTiers).toHaveBeenCalledWith({
      sdk: { id: 'sdk' },
      address: undefined,
      amountSats: undefined,
      isFeeIncluded: false,
    });
  });

  it('passes a null sdk and no amount when there is no sdk or no amount', async () => {
    mockSdk = undefined;
    await renderHook(() =>
      useSelfCustodialFeeRail({
        paymentDetail: paymentDetail({
          settlementAmount: { amount: 0, currency: WalletCurrency.Btc },
        }),
        isActive: true,
      }),
    );

    expect(mockUseOnchainFeeTiers).toHaveBeenCalledWith({
      sdk: null,
      address: 'bc1qaddress',
      amountSats: undefined,
      isFeeIncluded: false,
    });
  });

  it('quotes a send-all with the fee taken out of the amount', async () => {
    await renderHook(() =>
      useSelfCustodialFeeRail({
        paymentDetail: paymentDetail({ isFeeIncluded: true }),
        isActive: true,
      }),
    );

    expect(mockUseOnchainFeeTiers).toHaveBeenCalledWith(
      expect.objectContaining({ isFeeIncluded: true }),
    );
  });

  it('passes nothing when there is no payment detail', async () => {
    await renderHook(() => useSelfCustodialFeeRail({ paymentDetail: null, isActive: true }));

    expect(mockUseOnchainFeeTiers).toHaveBeenCalledWith({
      sdk: { id: 'sdk' },
      address: undefined,
      amountSats: undefined,
      isFeeIncluded: false,
    });
  });

  it.each([
    [SdkFeeError.InsufficientFunds, 'Insufficient funds'],
    [SdkFeeError.InvalidInput, 'Too low for on-chain'],
    [SdkFeeError.NetworkError, 'Network error. Please check your connection and try again.'],
    [SdkFeeError.Generic, 'Unable to estimate fees. Please try a different amount.'],
  ])('maps the %s sdk error to its message', async (error, message) => {
    mockUseOnchainFeeTiers.mockReturnValue({
      tiers: TIERS,
      error,
      failures: 2,
      hasQuote: false,
      isQuoting: false,
      quote: QUOTE,
    });

    const { result } = await renderHook(() =>
      useSelfCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: true }),
    );

    expect(result.current).toEqual({
      tiers: TIERS,
      errorMessage: message,
      isSelfPayment: false,
      // Too low is the one fee error the sender fixes on amount entry.
      isAmountTooLow: error === SdkFeeError.InvalidInput,
      // The reason and the failure count pass through, for the amount step's sheet.
      sdkError: error,
      sdkFailures: 2,
      hasQuote: false,
      isQuoting: false,
      quote: QUOTE,
    });
  });
});

describe('useCustodialFeeRail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseCustodialOnchainFeeTiers.mockReturnValue({
      tiers: TIERS,
      hasError: false,
      isSelfPayment: false,
      isAmountTooLow: false,
      hasQuote: true,
      isQuoting: false,
    });
  });

  it('quotes the settlement amount from the sending wallet while active', async () => {
    const { result } = await renderHook(() =>
      useCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: true }),
    );

    expect(mockUseCustodialOnchainFeeTiers).toHaveBeenCalledWith({
      walletId: 'btc-wallet',
      address: 'bc1qaddress',
      amount: 5000,
      quote: FEE_QUOTE,
    });
    expect(result.current).toEqual({
      tiers: TIERS,
      errorMessage: undefined,
      isSelfPayment: false,
      isAmountTooLow: false,
      hasQuote: true,
      isQuoting: false,
    });
  });

  it('prefers the amount the destination specifies', async () => {
    await renderHook(() =>
      useCustodialFeeRail({
        paymentDetail: paymentDetail({
          destinationSpecifiedAmount: { amount: 777, currency: WalletCurrency.Btc },
        }),
        isActive: true,
      }),
    );

    expect(mockUseCustodialOnchainFeeTiers).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 777 }),
    );
  });

  it('passes nothing to quote while inactive', async () => {
    await renderHook(() =>
      useCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: false }),
    );

    expect(mockUseCustodialOnchainFeeTiers).toHaveBeenCalledWith({
      walletId: undefined,
      address: undefined,
      amount: undefined,
      quote: undefined,
    });
  });

  it('passes nothing to quote when there is no payment detail', async () => {
    await renderHook(() => useCustodialFeeRail({ paymentDetail: null, isActive: true }));

    expect(mockUseCustodialOnchainFeeTiers).toHaveBeenCalledWith({
      walletId: undefined,
      address: undefined,
      amount: undefined,
      quote: undefined,
    });
  });

  it('reports a quote failure as a non-blocking fee error while quoting', async () => {
    mockUseCustodialOnchainFeeTiers.mockReturnValue({
      tiers: TIERS,
      hasError: true,
      isSelfPayment: false,
      isAmountTooLow: false,
      hasQuote: false,
      isQuoting: true,
    });

    const { result } = await renderHook(() =>
      useCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: true }),
    );

    expect(result.current).toEqual({
      tiers: TIERS,
      errorMessage: i18nObject('en').common.feeError(),
      isSelfPayment: false,
      isAmountTooLow: false,
      hasQuote: false,
      isQuoting: true,
    });
    expect(result.current.errorMessage).toBe('Unable to calculate fee');
  });

  it('names a self-payment rejection, which no retry can fix', async () => {
    mockUseCustodialOnchainFeeTiers.mockReturnValue({
      tiers: TIERS,
      hasError: true,
      isSelfPayment: true,
      isAmountTooLow: false,
      hasQuote: false,
      isQuoting: false,
    });

    const { result } = await renderHook(() =>
      useCustodialFeeRail({ paymentDetail: paymentDetail(), isActive: true }),
    );

    expect(result.current.isSelfPayment).toBe(true);
    expect(result.current.errorMessage).toBe(
      i18nObject('en').SendBitcoinScreen.onchainSelfPayment(),
    );
  });
});
