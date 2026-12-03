import { useCardBalance } from '@app/hooks/use-card-balance';
import { renderHook } from '@testing-library/react-native';

const mockUseIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

const mockUseCardBalanceQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardBalanceQuery: (opts: Record<string, unknown>) => mockUseCardBalanceQuery(opts),
}));

const mockMoneyAmountToDisplayCurrencyString = jest.fn();
const mockFormatMoneyAmount = jest.fn();
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    moneyAmountToDisplayCurrencyString: mockMoneyAmountToDisplayCurrencyString,
    formatMoneyAmount: mockFormatMoneyAmount,
  }),
}));

jest.mock('@app/types/amounts', () => ({
  toBtcMoneyAmount: (amount: number) => ({
    amount,
    currency: 'BTC',
    currencyCode: 'BTC',
  }),
}));

describe('useCardBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockMoneyAmountToDisplayCurrencyString.mockReturnValue('~ $100.00');
    mockFormatMoneyAmount.mockReturnValue('0.0015 BTC');
  });

  it('returns formatted balance strings', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: { cardBalance: { available: 15000, pending: 0, posted: 15000 } },
      loading: false,
      error: undefined,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.balancePrimary).toBe('0.0015 BTC');
    expect(result.current.balanceSecondary).toBe('~ $100.00');
  });

  it('returns empty strings when display functions return null', async () => {
    mockMoneyAmountToDisplayCurrencyString.mockReturnValue(null);
    mockFormatMoneyAmount.mockReturnValue(null);
    mockUseCardBalanceQuery.mockReturnValue({
      data: { cardBalance: { available: 0, pending: 0, posted: 0 } },
      loading: false,
      error: undefined,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.balancePrimary).toBe('');
    expect(result.current.balanceSecondary).toBe('');
  });

  it('returns loading state', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.loading).toBe(true);
  });

  it('returns error', async () => {
    const mockError = new Error('Balance error');
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: mockError,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.error).toBe(mockError);
  });

  it('skips query when not authenticated', async () => {
    mockUseIsAuthed.mockReturnValue(false);
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    });

    await renderHook(() => useCardBalance('card-1'));

    expect(mockUseCardBalanceQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('skips query when cardId is undefined', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    });

    await renderHook(() => useCardBalance(undefined));

    expect(mockUseCardBalanceQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('uses network-only fetch policy with poll interval', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
    });

    await renderHook(() => useCardBalance('card-1'));

    expect(mockUseCardBalanceQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        fetchPolicy: 'network-only',
        pollInterval: 30_000,
      }),
    );
  });

  it('leaves availableSats undefined until the balance arrives', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.availableSats).toBeUndefined();
  });

  it('keeps availableSats undefined when the request fails', async () => {
    const error = new Error('card balance unavailable');
    mockUseCardBalanceQuery.mockReturnValue({ data: undefined, loading: false, error });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.availableSats).toBeUndefined();
    expect(result.current.error).toBe(error);
  });

  it('reports a confirmed zero balance as zero', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: { cardBalance: { available: 0, pending: 0, posted: 0 } },
      loading: false,
      error: undefined,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.availableSats).toBe(0);
  });

  it('exposes the query refetch', async () => {
    const refetch = jest.fn();
    mockUseCardBalanceQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch,
    });

    const { result } = await renderHook(() => useCardBalance('card-1'));

    expect(result.current.refetch).toBe(refetch);
  });

  it('defaults available to 0 when data is null', async () => {
    mockUseCardBalanceQuery.mockReturnValue({
      data: { cardBalance: null },
      loading: false,
      error: undefined,
    });

    await renderHook(() => useCardBalance('card-1'));

    expect(mockMoneyAmountToDisplayCurrencyString).toHaveBeenCalledWith(
      expect.objectContaining({
        moneyAmount: expect.objectContaining({ amount: 0 }),
      }),
    );
  });
});
