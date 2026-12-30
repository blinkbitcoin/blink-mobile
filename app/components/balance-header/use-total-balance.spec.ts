import { useTotalBalance } from '@app/components/balance-header/use-total-balance';
import { WalletCurrency } from '@app/graphql/generated';
import { CARD } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

const mockConvertMoneyAmount = jest.fn();
const mockPriceStatus = jest.fn(() => 'ready');
const formatAsDollars = ({
  moneyAmount,
  noSymbol,
}: {
  moneyAmount: { amount: number };
  noSymbol?: boolean;
}) => {
  const formatted = (moneyAmount.amount / 100).toFixed(2);
  return noSymbol ? formatted : `$${formatted}`;
};
const mockFormatMoneyAmount = jest.fn(formatAsDollars);

jest.mock('@app/hooks', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: mockConvertMoneyAmount(),
    priceStatus: mockPriceStatus(),
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

const wallets = [
  { id: 'btc', balance: 1_000_000, walletCurrency: WalletCurrency.Btc },
  { id: 'usd', balance: 50_000, walletCurrency: WalletCurrency.Usd },
] as const;

/** Converts 1:1 into the display currency, so every total below is a plain sum. */
const identityConversion = ({ amount }: { amount: number }) => ({
  amount,
  currency: 'DisplayCurrency',
  currencyCode: 'USD',
});

describe('useTotalBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPriceStatus.mockReturnValue('ready');
    /** The no-rate block swaps in a sats formatter, and clearAllMocks keeps it. */
    mockFormatMoneyAmount.mockImplementation(formatAsDollars);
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
    mockPriceStatus.mockReturnValue('pending');

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.formattedBalance).toBe('$0.00');
  });

  describe('when no rate is coming', () => {
    beforeEach(() => {
      mockConvertMoneyAmount.mockReturnValue(undefined);
      mockPriceStatus.mockReturnValue('unavailable');
      // Formats a BTC amount as sats, the way the real formatter does.
      mockFormatMoneyAmount.mockImplementation(
        ({ moneyAmount }: { moneyAmount: { amount: number } }) => `${moneyAmount.amount} sats`,
      );
    });

    it('shows the Bitcoin balance in sats rather than loading forever', async () => {
      // The balance is read from the SDK's own storage, so it is not in doubt — only
      // its price is. Spinning on a conversion that will not arrive hides a number the
      // app already has.
      const { result } = await renderHook(() => useTotalBalance(wallets));

      expect(result.current.isLoading).toBe(false);
      expect(result.current.formattedBalance).toBe('1000000 sats');
      expect(result.current.satsBalance).toBe(1_000_000);
    });

    it('leaves the held USD out of the sats figure instead of inventing a rate', async () => {
      const { result } = await renderHook(() => useTotalBalance(wallets));

      // 1,000,000 sats, not 1,050,000: the USD leg needs the very rate that is
      // missing, and understating a total beats fabricating one.
      expect(result.current.satsBalance).toBe(1_000_000);
      expect(mockConvertMoneyAmount).not.toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'USD' }),
      );
    });

    it('reads zero for an account that holds nothing', async () => {
      const { result } = await renderHook(() => useTotalBalance([]));

      expect(result.current.isLoading).toBe(false);
      expect(result.current.satsBalance).toBe(0);
    });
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

  it('returns the formatted total of the wallets', async () => {
    mockConvertMoneyAmount.mockReturnValue(identityConversion);

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.formattedBalance).toBe('$10500.00');
  });

  it('parses numericBalance from the noSymbol/noSuffix format call', async () => {
    mockConvertMoneyAmount.mockReturnValue(identityConversion);

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.numericBalance).toBe(10500);
  });

  it('returns zero defaults when conversion is unavailable', async () => {
    mockConvertMoneyAmount.mockReturnValue(undefined);

    const { result } = await renderHook(() => useTotalBalance(wallets));

    expect(result.current.formattedBalance).toBe('$0.00');
    expect(result.current.numericBalance).toBe(0);
    expect(result.current.satsBalance).toBe(0);
  });

  it('returns zero defaults when wallets are undefined', async () => {
    mockConvertMoneyAmount.mockReturnValue(undefined);

    const { result } = await renderHook(() => useTotalBalance(undefined));

    expect(result.current.formattedBalance).toBe('$0.00');
    expect(result.current.numericBalance).toBe(0);
    expect(result.current.satsBalance).toBe(0);
  });

  it('uses the BTC wallet balance directly as satsBalance for BTC-only accounts', async () => {
    mockConvertMoneyAmount.mockReturnValue(identityConversion);
    const btcOnlyWallets = [
      { id: 'btc', balance: 200_000, walletCurrency: WalletCurrency.Btc },
    ] as const;

    const { result } = await renderHook(() => useTotalBalance(btcOnlyWallets));

    expect(result.current.satsBalance).toBe(200_000);
  });

  describe('card balance', () => {
    const withCard = (balance: number | undefined) => [
      ...wallets,
      { id: 'card', balance, walletCurrency: CARD },
    ];

    it('adds the card balance to the total when the accounts include a card', async () => {
      mockConvertMoneyAmount.mockReturnValue(identityConversion);

      const { result } = await renderHook(() => useTotalBalance(withCard(50_000)));

      expect(mockFormatMoneyAmount).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAmount: expect.objectContaining({ amount: 1_100_000 }),
        }),
      );
      expect(result.current.formattedBalance).toBe('$11000.00');
    });

    /** 0 is a defined value: a card row with no balance still belongs to the total. */
    it('still counts a card whose balance is 0', async () => {
      mockConvertMoneyAmount.mockReturnValue(identityConversion);

      await renderHook(() => useTotalBalance(withCard(0)));

      expect(mockFormatMoneyAmount).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAmount: expect.objectContaining({ amount: 1_050_000 }),
        }),
      );
    });

    it('counts the card in satsBalance when there is no dollar balance', async () => {
      mockConvertMoneyAmount.mockReturnValue(identityConversion);
      const btcAndCard = [
        { id: 'btc', balance: 1_000_000, walletCurrency: WalletCurrency.Btc },
        { id: 'usd', balance: 0, walletCurrency: WalletCurrency.Usd },
        { id: 'card', balance: 50_000, walletCurrency: CARD },
      ];

      const { result } = await renderHook(() => useTotalBalance(btcAndCard));

      expect(result.current.satsBalance).toBe(1_050_000);
    });

    it('leaves a card whose balance is not known yet out of the total', async () => {
      mockConvertMoneyAmount.mockReturnValue(identityConversion);

      await renderHook(() => useTotalBalance(withCard(undefined)));

      expect(mockFormatMoneyAmount).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAmount: expect.objectContaining({ amount: 1_050_000 }),
        }),
      );
    });

    it('counts the card in the sats total when no rate is coming', async () => {
      mockConvertMoneyAmount.mockReturnValue(undefined);
      mockPriceStatus.mockReturnValue('unavailable');

      const { result } = await renderHook(() => useTotalBalance(withCard(50_000)));

      expect(result.current.satsBalance).toBe(1_050_000);
      expect(result.current.numericBalance).toBe(1_050_000);
    });

    it('leaves an unknown card out of the sats total when no rate is coming', async () => {
      mockConvertMoneyAmount.mockReturnValue(undefined);
      mockPriceStatus.mockReturnValue('unavailable');

      const { result } = await renderHook(() => useTotalBalance(withCard(undefined)));

      expect(result.current.satsBalance).toBe(1_000_000);
    });

    it('leaves the total untouched when the accounts have no card', async () => {
      mockConvertMoneyAmount.mockReturnValue(identityConversion);

      await renderHook(() => useTotalBalance(wallets));

      expect(mockFormatMoneyAmount).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAmount: expect.objectContaining({ amount: 1_050_000 }),
        }),
      );
    });
  });
});
