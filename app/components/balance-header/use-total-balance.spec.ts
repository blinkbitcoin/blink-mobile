import { useTotalBalance } from '@app/components/balance-header/use-total-balance';
import { WalletCurrency } from '@app/graphql/generated';
import { renderHook } from '@testing-library/react-native';

const mockConvertMoneyAmount = jest.fn();
const defaultFormat = ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
  `$${(moneyAmount.amount / 100).toFixed(2)}`;
const mockFormatMoneyAmount = jest.fn(defaultFormat);

jest.mock('@app/hooks', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount() }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

const wallets = [
  { id: 'btc', balance: 1_000_000, walletCurrency: WalletCurrency.Btc },
  { id: 'usd', balance: 50_000, walletCurrency: WalletCurrency.Usd },
] as const;

describe('useTotalBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFormatMoneyAmount.mockImplementation(defaultFormat);
  });

  /** satsBalance feeds thresholds read without consulting isLoading (the backup nudge),
   *  so it must not move when the region verdict lands. Nothing here reads the verdict,
   *  which is what keeps it steady. */
  it('keeps satsBalance steady across the region verdict', async () => {
    mockConvertMoneyAmount.mockReturnValue(({ amount }: { amount: number }) => ({
      amount,
      currency: 'DisplayCurrency',
      currencyCode: 'USD',
    }));

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.satsBalance).toBe(1_050_000);
  });

  it('flags isLoading=true while price conversion is bootstrapping (account-switch window)', async () => {
    mockConvertMoneyAmount.mockReturnValue(undefined);

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.formattedBalance).toBe('$0.00');
  });

  it('flags isLoading=false once price conversion resolves', async () => {
    mockConvertMoneyAmount.mockReturnValue(({ amount }: { amount: number }) => ({
      amount,
      currency: 'DisplayCurrency',
      currencyCode: 'USD',
    }));

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.isLoading).toBe(false);
  });

  it('always counts the USD contribution, restricted regions and Anon included', async () => {
    const convert = jest.fn(({ amount }: { amount: number }) => ({
      amount,
      currency: 'DisplayCurrency',
      currencyCode: 'USD',
    }));
    mockConvertMoneyAmount.mockReturnValue(convert);

    await renderHook(() => useTotalBalance(wallets));

    const usdCalls = convert.mock.calls.filter(
      (args) => (args[0] as unknown as { currencyCode: string }).currencyCode === 'USD',
    );
    expect(usdCalls[0][0]).toEqual(
      expect.objectContaining({ amount: 50_000, currencyCode: 'USD' }),
    );
  });

  describe('totals', () => {
    const identity = ({ amount }: { amount: number }) => ({
      amount,
      currency: 'DisplayCurrency',
      currencyCode: 'USD',
    });

    it('formats the summed display amount and parses the unsymbolled string as the numeric balance', async () => {
      mockConvertMoneyAmount.mockReturnValue(identity);
      mockFormatMoneyAmount.mockImplementation(
        ({ moneyAmount, noSymbol }: { moneyAmount: { amount: number }; noSymbol?: boolean }) =>
          noSymbol
            ? (moneyAmount.amount / 100).toFixed(2)
            : `$${(moneyAmount.amount / 100).toFixed(2)}`,
      );

      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current).toEqual({
        formattedBalance: '$10500.00',
        numericBalance: 10500,
        satsBalance: 1_050_000,
        isLoading: false,
      });
      expect(mockFormatMoneyAmount).toHaveBeenCalledWith({
        moneyAmount: {
          amount: 1_050_000,
          currency: 'DisplayCurrency',
          currencyCode: 'USD',
        },
        noSymbol: true,
        noSuffix: true,
      });
    });

    it('falls back to 0 when the unsymbolled amount is not a plain number', async () => {
      mockConvertMoneyAmount.mockReturnValue(identity);
      mockFormatMoneyAmount.mockImplementation(() => '1,050.00');

      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current.numericBalance).toBe(0);
      expect(result.current.formattedBalance).toBe('1,050.00');
    });

    it('reports the BTC wallet balance as sats when the USD wallet is empty', async () => {
      // Converting back to BTC would double-count, so the raw BTC balance is used.
      const convert = jest.fn((amount: { amount: number }, target: string) =>
        target === WalletCurrency.Btc
          ? { amount: 999, currency: WalletCurrency.Btc, currencyCode: 'BTC' }
          : identity(amount),
      );
      mockConvertMoneyAmount.mockReturnValue(convert);

      const { result } = await renderHook(() =>
        useTotalBalance([
          { id: 'btc', balance: 2_000, walletCurrency: WalletCurrency.Btc },
          { id: 'usd', balance: 0, walletCurrency: WalletCurrency.Usd },
        ]),
      );

      expect(result.current.satsBalance).toBe(2_000);
    });

    it('uses the total converted back to BTC when the USD wallet holds funds', async () => {
      const convert = jest.fn((amount: { amount: number }, target: string) =>
        target === WalletCurrency.Btc
          ? { amount: 777, currency: WalletCurrency.Btc, currencyCode: 'BTC' }
          : identity(amount),
      );
      mockConvertMoneyAmount.mockReturnValue(convert);

      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current.satsBalance).toBe(777);
      expect(convert).toHaveBeenLastCalledWith(
        { amount: 1_050_000, currency: 'DisplayCurrency', currencyCode: 'USD' },
        WalletCurrency.Btc,
      );
    });

    it('reports 0 sats when both wallets are empty and the BTC conversion fails', async () => {
      const convert = jest.fn((amount: { amount: number }, target: string) =>
        target === WalletCurrency.Btc ? undefined : identity(amount),
      );
      mockConvertMoneyAmount.mockReturnValue(convert);

      const { result } = await renderHook(() =>
        useTotalBalance([
          { id: 'btc', balance: 0, walletCurrency: WalletCurrency.Btc },
          { id: 'usd', balance: 0, walletCurrency: WalletCurrency.Usd },
        ]),
      );

      expect(result.current.satsBalance).toBe(0);
    });

    it('reports 0 sats when the BTC conversion yields a non-numeric amount', async () => {
      const convert = jest.fn((amount: { amount: number }, target: string) =>
        target === WalletCurrency.Btc
          ? { amount: 'not-a-number', currency: WalletCurrency.Btc, currencyCode: 'BTC' }
          : identity(amount),
      );
      mockConvertMoneyAmount.mockReturnValue(convert);

      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current.satsBalance).toBe(0);
    });

    it('returns the zero total, not loading, when a conversion yields nothing', async () => {
      mockConvertMoneyAmount.mockReturnValue(() => undefined);

      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current).toEqual({
        formattedBalance: '$0.00',
        numericBalance: 0,
        satsBalance: 0,
        isLoading: false,
      });
    });

    it('converts NaN amounts when no wallets are given', async () => {
      const convert = jest.fn(identity);
      mockConvertMoneyAmount.mockReturnValue(convert);

      const { result } = await renderHook(() => useTotalBalance(undefined));

      expect(convert.mock.calls[0][0]).toEqual(
        expect.objectContaining({ amount: NaN, currencyCode: 'BTC' }),
      );
      expect(convert.mock.calls[1][0]).toEqual(
        expect.objectContaining({ amount: NaN, currencyCode: 'USD' }),
      );
      expect(result.current.satsBalance).toBe(0);
    });
  });
});
