import { WalletCurrency } from '@app/graphql/generated';
import { useConvertMoneyDetails } from '@app/screens/conversion-flow/use-convert-money-details';
import {
  DisplayCurrency,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { act, renderHook } from '@testing-library/react-native';

// Value of one minor unit, in sats. Display currency is USD-like.
const SATS_PER_UNIT: Record<WalletOrDisplayCurrency, number> = {
  [WalletCurrency.Btc]: 1,
  [WalletCurrency.Usd]: 10,
  [DisplayCurrency]: 10,
};

const convertWithRounding = <T extends WalletOrDisplayCurrency>(
  moneyAmount: MoneyAmount<WalletOrDisplayCurrency>,
  toCurrency: T,
  roundingFn: (value: number) => number,
): MoneyAmount<T> => ({
  amount: roundingFn(
    (moneyAmount.amount * SATS_PER_UNIT[moneyAmount.currency]) / SATS_PER_UNIT[toCurrency],
  ),
  currency: toCurrency,
  currencyCode: toCurrency === DisplayCurrency ? 'USD' : toCurrency,
});

const mockPriceConversion = jest.fn();
jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => mockPriceConversion(),
}));

const zeroDisplayAmount: MoneyAmount<DisplayCurrency> = {
  amount: 0,
  currency: DisplayCurrency,
  currencyCode: 'USD',
};
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ zeroDisplayAmount }),
}));

const btcWallet = { id: 'btc-wallet', balance: 1000, walletCurrency: WalletCurrency.Btc };
const usdWallet = { id: 'usd-wallet', balance: 500, walletCurrency: WalletCurrency.Usd };

const btc = (amount: number): MoneyAmount<WalletCurrency> => ({
  amount,
  currency: WalletCurrency.Btc,
  currencyCode: 'BTC',
});
const usd = (amount: number): MoneyAmount<WalletCurrency> => ({
  amount,
  currency: WalletCurrency.Usd,
  currencyCode: 'USD',
});
const display = (amount: number): MoneyAmount<DisplayCurrency> => ({
  amount,
  currency: DisplayCurrency,
  currencyCode: 'USD',
});

const withPrices = () =>
  mockPriceConversion.mockReturnValue({
    convertMoneyAmount: <T extends WalletOrDisplayCurrency>(
      moneyAmount: MoneyAmount<WalletOrDisplayCurrency>,
      toCurrency: T,
    ) => convertWithRounding(moneyAmount, toCurrency, Math.round),
    convertMoneyAmountWithRounding: convertWithRounding,
  });

describe('useConvertMoneyDetails', () => {
  beforeEach(() => {
    mockPriceConversion.mockReset();
    withPrices();
  });

  describe('without usable inputs', () => {
    it('returns an inert result when no wallets are given', () => {
      const { result } = renderHook(() => useConvertMoneyDetails());

      expect(result.current).toEqual({
        moneyAmount: zeroDisplayAmount,
        setMoneyAmount: expect.any(Function),
        setWallets: expect.any(Function),
        displayAmount: undefined,
        settlementSendAmount: undefined,
        settlementReceiveAmount: undefined,
        toggleAmountCurrency: undefined,
        convertMoneyAmount: undefined,
        fromWallet: undefined,
        toWallet: undefined,
        canToggleWallet: false,
        toggleWallet: undefined,
        isValidAmount: false,
      });
    });

    it('returns an inert result while prices are not loaded', () => {
      mockPriceConversion.mockReturnValue({
        convertMoneyAmount: undefined,
        convertMoneyAmountWithRounding: undefined,
      });

      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.fromWallet).toBeUndefined();
      expect(result.current.isValidAmount).toBe(false);
    });

    it('returns an inert result when only the rounding converter is missing', () => {
      mockPriceConversion.mockReturnValue({
        convertMoneyAmount: jest.fn(),
        convertMoneyAmountWithRounding: undefined,
      });

      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.convertMoneyAmount).toBeUndefined();
      expect(result.current.canToggleWallet).toBe(false);
    });

    it('becomes active once wallets are set later', () => {
      const { result } = renderHook(() => useConvertMoneyDetails());

      act(() => result.current.setWallets({ fromWallet: usdWallet, toWallet: btcWallet }));

      expect(result.current.fromWallet).toBe(usdWallet);
      expect(result.current.toWallet).toBe(btcWallet);
      expect(result.current.canToggleWallet).toBe(true);
    });
  });

  describe('initial wallets', () => {
    it('keeps the given order when the from wallet has a balance', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.fromWallet).toBe(btcWallet);
      expect(result.current.toWallet).toBe(usdWallet);
    });

    it('swaps the wallets when the from wallet is empty', () => {
      const emptyBtc = { ...btcWallet, balance: 0 };
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: emptyBtc,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.fromWallet).toBe(usdWallet);
      expect(result.current.toWallet).toBe(emptyBtc);
    });
  });

  describe('amounts', () => {
    it('derives display, send and receive amounts from the entered amount', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(btc(150)));

      expect(result.current.moneyAmount).toEqual(btc(150));
      expect(result.current.displayAmount).toEqual(display(15));
      expect(result.current.settlementSendAmount).toEqual(btc(150));
      expect(result.current.settlementReceiveAmount).toEqual(usd(15));
      expect(result.current.isValidAmount).toBe(true);
    });

    it('is invalid for a zero amount', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.settlementSendAmount).toEqual(btc(0));
      expect(result.current.isValidAmount).toBe(false);
    });

    it('is invalid when the amount exceeds the from wallet balance', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(btc(1001)));

      expect(result.current.isValidAmount).toBe(false);
    });

    it('is valid when the amount equals the from wallet balance', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(btc(1000)));

      expect(result.current.isValidAmount).toBe(true);
    });

    it('is invalid when the received amount rounds down to zero', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      // 6 sats is 0.6 cents: rounds to 1 for display but floors to 0 on receipt
      act(() => result.current.setMoneyAmount(btc(6)));

      expect(result.current.settlementReceiveAmount).toEqual(usd(1));
      expect(result.current.isValidAmount).toBe(false);
    });

    it('exposes the price converter', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      expect(result.current.convertMoneyAmount?.(usd(3), WalletCurrency.Btc)).toEqual(btc(30));
    });
  });

  describe('toggleAmountCurrency', () => {
    it('converts a display amount into the from wallet currency', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(display(7)));
      act(() => result.current.toggleAmountCurrency?.());

      expect(result.current.moneyAmount).toEqual(btc(70));
    });

    it('converts a wallet amount back into the display currency', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(btc(70)));
      act(() => result.current.toggleAmountCurrency?.());

      expect(result.current.moneyAmount).toEqual(display(7));
    });
  });

  describe('toggleWallet', () => {
    it('swaps the wallets and resets the amount to the display currency', () => {
      const { result } = renderHook(() =>
        useConvertMoneyDetails({
          initialFromWallet: btcWallet,
          initialToWallet: usdWallet,
        }),
      );

      act(() => result.current.setMoneyAmount(btc(200)));
      act(() => result.current.toggleWallet?.());

      expect(result.current.fromWallet).toBe(usdWallet);
      expect(result.current.toWallet).toBe(btcWallet);
      expect(result.current.moneyAmount).toEqual(display(20));
      expect(result.current.settlementSendAmount).toEqual(usd(20));
      expect(result.current.settlementReceiveAmount).toEqual(btc(200));
    });
  });

  it('keeps setWallets stable across renders', () => {
    const { result, rerender } = renderHook(() => useConvertMoneyDetails());
    const first = result.current.setWallets;

    rerender({});

    expect(result.current.setWallets).toBe(first);
  });
});
