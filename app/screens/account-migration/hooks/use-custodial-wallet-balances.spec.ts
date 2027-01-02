import { WalletCurrency } from '@app/graphql/generated';
import { useCustodialWalletBalances } from '@app/screens/account-migration/hooks/use-custodial-wallet-balances';
import { renderHook } from '@testing-library/react-native';

const mockUseWalletOverviewScreenQuery = jest.fn();
let mockIsAuthed = true;

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useWalletOverviewScreenQuery: (...args: unknown[]) => mockUseWalletOverviewScreenQuery(...args),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => mockIsAuthed,
}));

const queryResult = (btcBalance: number, usdBalance: number) => ({
  data: {
    me: {
      defaultAccount: {
        wallets: [
          { id: 'btc-1', walletCurrency: WalletCurrency.Btc, balance: btcBalance },
          { id: 'usd-1', walletCurrency: WalletCurrency.Usd, balance: usdBalance },
        ],
      },
    },
  },
  loading: false,
  error: undefined,
  refetch: jest.fn(),
});

describe('useCustodialWalletBalances', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed = true;
    mockUseWalletOverviewScreenQuery.mockReturnValue(queryResult(1000, 500));
  });

  it('extracts the BTC/USD balances and wallet ids from the shared query', async () => {
    const { result } = await renderHook(() => useCustodialWalletBalances());

    expect(result.current.btcBalanceSats).toBe(1000);
    expect(result.current.usdBalanceCents).toBe(500);
    expect(result.current.walletIds).toEqual(['btc-1', 'usd-1']);
    expect(result.current.isReady).toBe(true);
    expect(result.current.hasError).toBe(false);
  });

  it('defaults balances to zero but stays not-ready when the wallets are absent', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      data: { me: { defaultAccount: {} } },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCustodialWalletBalances());

    expect(result.current.btcBalanceSats).toBe(0);
    expect(result.current.usdBalanceCents).toBe(0);
    /** wallets === undefined, so the zeros are unknown, not real: never present as ready. */
    expect(result.current.isReady).toBe(false);
  });

  it('stays not-ready while the query loads', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCustodialWalletBalances());

    expect(result.current.loading).toBe(true);
    expect(result.current.isReady).toBe(false);
  });

  it('reports the error and stays not-ready when the query fails', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: new Error('network'),
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCustodialWalletBalances());

    expect(result.current.hasError).toBe(true);
    expect(result.current.isReady).toBe(false);
  });

  it('skips the query when unauthenticated', async () => {
    mockIsAuthed = false;

    await renderHook(() => useCustodialWalletBalances());

    expect(mockUseWalletOverviewScreenQuery).toHaveBeenCalledWith(
      expect.objectContaining({ skip: true }),
    );
  });

  it('skips the query when skip is requested', async () => {
    await renderHook(() => useCustodialWalletBalances({ skip: true }));

    expect(mockUseWalletOverviewScreenQuery).toHaveBeenCalledWith(
      expect.objectContaining({ skip: true }),
    );
  });

  it('forwards the fetchPolicy override so the commit screen can read a fresh figure', async () => {
    await renderHook(() => useCustodialWalletBalances({ fetchPolicy: 'cache-and-network' }));

    expect(mockUseWalletOverviewScreenQuery).toHaveBeenCalledWith(
      expect.objectContaining({ fetchPolicy: 'cache-and-network' }),
    );
  });

  it('passes the query refetch through', async () => {
    const refetch = jest.fn();
    mockUseWalletOverviewScreenQuery.mockReturnValue({ ...queryResult(1, 1), refetch });

    const { result } = await renderHook(() => useCustodialWalletBalances());

    expect(result.current.refetch).toBe(refetch);
  });
});
