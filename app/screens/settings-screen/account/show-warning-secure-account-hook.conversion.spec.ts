import { useShowWarningSecureAccount } from '@app/screens/settings-screen/account/show-warning-secure-account-hook';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

type Convert = (
  amount: MoneyAmount<WalletOrDisplayCurrency>,
  toCurrency: WalletOrDisplayCurrency,
) => MoneyAmount<WalletOrDisplayCurrency> | undefined;

let mockConvertMoneyAmount: Convert | undefined;
let mockIsAuthed = true;
let mockData: unknown;
const mockUseQuery = jest.fn();

jest.mock('@app/hooks', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useWarningSecureAccountQuery: (options: unknown) => {
    mockUseQuery(options);
    return { data: mockData };
  },
}));

const accountWith = (level: string, btcBalance: number, usdBalance: number) => ({
  me: {
    id: 'user',
    defaultAccount: {
      id: 'account',
      level,
      wallets: [
        { id: 'btc', balance: btcBalance, walletCurrency: 'BTC' },
        { id: 'usd', balance: usdBalance, walletCurrency: 'USD' },
      ],
    },
  },
});

// 1 sat = 0.05 cents, so 10,000 sats = $5
const satsToCents: Convert = (amount, toCurrency) => ({
  amount: amount.amount / 20,
  currency: toCurrency,
  currencyCode: toCurrency,
});

describe('useShowWarningSecureAccount with a price conversion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConvertMoneyAmount = satsToCents;
    mockIsAuthed = true;
    mockData = undefined;
  });

  it('queries cache-and-network and skips the query when not authenticated', async () => {
    mockIsAuthed = false;
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(mockUseQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-and-network',
      skip: true,
    });
    expect(result.current).toBe(false);
  });

  it('returns false while there is no data', async () => {
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(mockUseQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-and-network',
      skip: false,
    });
    expect(result.current).toBe(false);
  });

  it('counts the BTC balance converted to USD towards the $5 threshold', async () => {
    mockData = accountWith('ZERO', 8000, 100);
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    // 8000 sats -> 400 cents, plus 100 cents = exactly $5
    expect(result.current).toBe(true);
  });

  it('returns false when the converted total stays below $5', async () => {
    mockData = accountWith('ZERO', 7980, 100);
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(result.current).toBe(false);
  });

  it('ignores the BTC balance when no price is available', async () => {
    mockConvertMoneyAmount = undefined;
    mockData = accountWith('ZERO', 1_000_000, 100);
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(result.current).toBe(false);
  });

  it('ignores the BTC balance when the conversion yields nothing', async () => {
    mockConvertMoneyAmount = () => undefined;
    mockData = accountWith('ZERO', 1_000_000, 500);
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(result.current).toBe(true);
  });

  it('returns false for a level one account regardless of balance', async () => {
    mockData = accountWith('ONE', 1_000_000, 100_000);
    const { result } = await renderHook(() => useShowWarningSecureAccount());

    expect(result.current).toBe(false);
  });
});
