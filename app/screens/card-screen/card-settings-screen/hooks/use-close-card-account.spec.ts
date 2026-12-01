import { CardStatus } from '@app/graphql/generated';
import { useCloseCardAccount } from '@app/screens/card-screen/card-settings-screen/hooks';
import { act, renderHook } from '@testing-library/react-native';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

const mockCardUpdateMutation = jest.fn();
const mockToastShow = jest.fn();
const mockReplace = jest.fn();
const mockUseCardData = jest.fn();
const mockUseCardBalanceQuery = jest.fn();
const mockDisplayString = jest.fn();
const mockIsAuthed = jest.fn();
let mockLoading = false;

jest.mock('@app/screens/card-screen/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardUpdateMutation: () => [mockCardUpdateMutation, { loading: mockLoading }],
  useCardBalanceQuery: (opts: unknown) => mockUseCardBalanceQuery(opts),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (
    input: readonly { message: string }[] | { errors: readonly { message: string }[] },
  ) => ('errors' in input ? input.errors : input).map((e) => e.message).join(', '),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    moneyAmountToDisplayCurrencyString: (args: unknown) => mockDisplayString(args),
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardSettings: {
          closeCardError: () => 'Failed to close card account',
          closeCardSuccessTitle: () => 'Card Account Closed',
          closeCardSuccessSubtitle: () => 'Your Visa card has been permanently closed.',
          closeCardSuccessButton: () => 'Back to Home',
        },
      },
    },
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (opts: { message: string }) => mockToastShow(opts),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    replace: mockReplace,
  }),
}));

jest.mock('@app/types/amounts', () => ({
  toBtcMoneyAmount: (sats: number) => ({ amount: sats, currency: 'BTC' }),
}));

describe('useCloseCardAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLoading = false;
    mockIsAuthed.mockReturnValue(true);
    mockDisplayString.mockReturnValue('~$15.00');
    mockUseCardBalanceQuery.mockReturnValue({
      data: { cardBalance: { pending: 0, available: 50000 } },
    });
    mockUseCardData.mockReturnValue({ card: { id: 'card-123' }, hasPhysicalCard: false });
  });

  describe('balance query', () => {
    it('queries the card balance cache-first for the current card', async () => {
      await renderHook(() => useCloseCardAccount());

      expect(mockUseCardBalanceQuery).toHaveBeenCalledWith({
        variables: { cardId: 'card-123' },
        skip: false,
        fetchPolicy: 'cache-first',
      });
    });

    it('skips the query with an empty card id when there is no card', async () => {
      mockUseCardData.mockReturnValue({ card: undefined, hasPhysicalCard: false });

      await renderHook(() => useCloseCardAccount());

      expect(mockUseCardBalanceQuery).toHaveBeenCalledWith({
        variables: { cardId: '' },
        skip: true,
        fetchPolicy: 'cache-first',
      });
    });

    it('skips the query when the user is not authenticated', async () => {
      mockIsAuthed.mockReturnValue(false);

      await renderHook(() => useCloseCardAccount());

      expect(mockUseCardBalanceQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
    });

    it('formats the available balance as an approximate BTC amount', async () => {
      await renderHook(() => useCloseCardAccount());

      expect(mockDisplayString).toHaveBeenCalledWith({
        moneyAmount: { amount: 50000, currency: 'BTC' },
        isApproximate: true,
      });
    });

    it('treats a missing balance as zero pending and zero available', async () => {
      mockUseCardBalanceQuery.mockReturnValue({ data: undefined });

      const { result } = await renderHook(() => useCloseCardAccount());

      expect(result.current.hasPendingTransactions).toBe(false);
      expect(result.current.hasPositiveBalance).toBe(false);
      expect(mockDisplayString).toHaveBeenCalledWith({
        moneyAmount: { amount: 0, currency: 'BTC' },
        isApproximate: true,
      });
    });

    it('detects pending transactions when pending sats are positive', async () => {
      mockUseCardBalanceQuery.mockReturnValue({
        data: { cardBalance: { pending: 1200, available: 0 } },
      });

      const { result } = await renderHook(() => useCloseCardAccount());

      expect(result.current.hasPendingTransactions).toBe(true);
      expect(result.current.hasPositiveBalance).toBe(false);
    });

    it('falls back to an empty balance string when the amount cannot be formatted', async () => {
      mockDisplayString.mockReturnValue(null);

      const { result } = await renderHook(() => useCloseCardAccount());

      expect(result.current.balanceDisplay).toBe('');
    });
  });

  it('returns expected shape', async () => {
    const { result } = await renderHook(() => useCloseCardAccount());

    expect(typeof result.current.closeCard).toBe('function');
    expect(typeof result.current.loading).toBe('boolean');
    expect(typeof result.current.hasPendingTransactions).toBe('boolean');
    expect(typeof result.current.hasPositiveBalance).toBe('boolean');
    expect(typeof result.current.balanceDisplay).toBe('string');
  });

  it('detects positive balance from available sats', async () => {
    const { result } = await renderHook(() => useCloseCardAccount());

    expect(result.current.hasPositiveBalance).toBe(true);
    expect(result.current.balanceDisplay).toBe('~$15.00');
  });

  it('detects no pending transactions when pending is 0', async () => {
    const { result } = await renderHook(() => useCloseCardAccount());

    expect(result.current.hasPendingTransactions).toBe(false);
  });

  it('does nothing when card is not available', async () => {
    mockUseCardData.mockReturnValue({ card: null, hasPhysicalCard: false });

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockCardUpdateMutation).not.toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to close card account',
        type: 'warning',
      }),
    );
  });

  it('warns instead of mutating while a close is already in flight', async () => {
    mockLoading = true;

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(result.current.loading).toBe(true);
    expect(mockCardUpdateMutation).not.toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to close card account',
        type: 'warning',
      }),
    );
  });

  it('calls cardUpdateMutation with correct variables', async () => {
    mockCardUpdateMutation.mockResolvedValue({
      data: { cardUpdate: { id: 'card-123', status: CardStatus.Canceled } },
    });

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockCardUpdateMutation).toHaveBeenCalledWith({
      variables: { input: { cardId: 'card-123', status: CardStatus.Canceled } },
    });
  });

  it('navigates to cardStatusScreen on success', async () => {
    mockCardUpdateMutation.mockResolvedValue({
      data: { cardUpdate: { id: 'card-123', status: CardStatus.Canceled } },
    });

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', {
      title: 'Card Account Closed',
      subtitle: 'Your Visa card has been permanently closed.',
      buttonLabel: 'Back to Home',
      navigateTo: 'Primary',
      iconName: 'info',
      iconColor: 'red',
      showCard: false,
      showAddToWallet: false,
    });
  });

  it('shows toast on GraphQL errors', async () => {
    mockCardUpdateMutation.mockResolvedValue({
      data: null,
      error: graphQLErrors('Card not found'),
    });

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Card not found' }),
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('shows warning toast when cardUpdate returns null', async () => {
    mockCardUpdateMutation.mockResolvedValue({
      data: { cardUpdate: null },
    });

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to close card account',
        type: 'warning',
      }),
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('shows toast on thrown error', async () => {
    mockCardUpdateMutation.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Network failure' }),
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('stays silent when the mutation throws something that is not an Error', async () => {
    // Looks off: a non-Error rejection gives the user no feedback at all.
    mockCardUpdateMutation.mockRejectedValue('boom');

    const { result } = await renderHook(() => useCloseCardAccount());

    await act(async () => {
      await result.current.closeCard();
    });

    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
