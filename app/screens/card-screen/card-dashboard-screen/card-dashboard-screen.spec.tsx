import { CardStatus } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardDashboardScreen } from '@app/screens/card-screen/card-dashboard-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

type RenderedScreen = Awaited<ReturnType<typeof render>>;

/** Host instances of a native type: test-renderer exposes only host elements. */
const hostsOfType = (view: RenderedScreen, type: string) =>
  view.container.queryAll((node) => node.type === type);

/** The screen's one ScrollView, which carries the refreshControl element as a prop. */
const scrollViewOf = (view: RenderedScreen) => {
  const scrollViews = hostsOfType(view, 'RCTScrollView');
  if (scrollViews.length !== 1) {
    throw new Error(`expected one ScrollView, found ${scrollViews.length}`);
  }
  return scrollViews[0];
};

const mockSetOptions = jest.fn();
const mockNavigate = jest.fn();
const mockIsFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: mockSetOptions,
    }),
    useIsFocused: () => mockIsFocused(),
  };
});

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

const mockUseCardData = jest.fn();
jest.mock('@app/hooks/use-card-holder', () => ({
  useCardHolder: () => ({ firstName: '', lastName: '', fullName: '', loading: false }),
}));

jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

const mockUseCardBalance = jest.fn();
jest.mock('@app/hooks/use-card-balance', () => ({
  useCardBalance: (options: { skip?: boolean }) => mockUseCardBalance(options),
}));

const mockRedirectToActivation = jest.fn();
const mockUseCardActivation = jest.fn();
jest.mock('@app/hooks/use-card-activation', () => ({
  useCardActivation: (options?: Record<string, unknown>) => mockUseCardActivation(options),
}));

const mockUseCardFreeze = jest.fn();
jest.mock('@app/screens/card-screen/card-dashboard-screen/hooks/use-card-freeze', () => ({
  useCardFreeze: () => mockUseCardFreeze(),
}));

const mockUseCardTransactions = jest.fn();
jest.mock('@app/screens/card-screen/card-dashboard-screen/hooks/use-card-transactions', () => ({
  useCardTransactions: (cardId: string | undefined) => mockUseCardTransactions(cardId),
}));

type CardFixture = {
  id: string;
  lastFour: string;
  status: CardStatus;
  cardType: string;
  createdAt: string;
};

const activeCard: CardFixture = {
  id: 'card-1',
  lastFour: '4242',
  status: CardStatus.Active,
  cardType: 'VIRTUAL',
  createdAt: '2024-01-01T00:00:00Z',
};

const lockedCard: CardFixture = {
  ...activeCard,
  status: CardStatus.Locked,
};

const canceledCard: CardFixture = {
  ...activeCard,
  status: CardStatus.Canceled,
};

const defaultCardData = {
  card: activeCard,
  usableCard: activeCard as CardFixture | undefined,
  loading: false,
  error: undefined,
  refetch: jest.fn(),
};

const defaultBalance = {
  balancePrimary: '150,000 SAT',
  balanceSecondary: '~ $100.00',
  loading: false,
  error: undefined,
};

const mockHandleLoadMore = jest.fn();
const mockRefetch = jest.fn();
const mockHandleFreeze = jest.fn();

const defaultTransactions = {
  transactions: [
    {
      date: 'Today',
      transactions: [
        {
          id: 'tx-1',
          merchantName: 'Coffee Shop',
          timeAgo: '2 hours ago',
          amount: '$5.50',
          status: 'completed' as const,
        },
        {
          id: 'tx-2',
          merchantName: 'Grocery Store',
          timeAgo: '5 hours ago',
          amount: '$25.00',
          status: 'pending' as const,
        },
      ],
    },
    {
      date: 'Yesterday',
      transactions: [
        {
          id: 'tx-3',
          merchantName: 'Restaurant',
          timeAgo: '1 day ago',
          amount: '$42.00',
          status: 'completed' as const,
        },
      ],
    },
  ],
  loading: false,
  handleLoadMore: mockHandleLoadMore,
  hasMore: true,
  fetchingMore: false,
  refetch: mockRefetch,
};

const defaultFreeze = {
  handleFreeze: mockHandleFreeze,
  loading: false,
};

const defaultActivation = {
  isPending: false,
  isWaiting: false,
  isReadStalled: false,
  redirect: mockRedirectToActivation,
};

const setupMocks = (overrides?: {
  cardData?: Partial<typeof defaultCardData>;
  balance?: Partial<typeof defaultBalance>;
  transactions?: Partial<typeof defaultTransactions>;
  freeze?: Partial<typeof defaultFreeze>;
  activation?: Partial<typeof defaultActivation>;
}) => {
  mockUseCardData.mockReturnValue({ ...defaultCardData, ...overrides?.cardData });
  mockUseCardBalance.mockReturnValue({ ...defaultBalance, ...overrides?.balance });
  mockUseCardTransactions.mockReturnValue({
    ...defaultTransactions,
    ...overrides?.transactions,
  });
  mockUseCardFreeze.mockReturnValue({ ...defaultFreeze, ...overrides?.freeze });
  mockUseCardActivation.mockReturnValue({
    ...defaultActivation,
    ...overrides?.activation,
  });
};

describe('CardDashboardScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);
    setupMocks();
  });

  describe('loading state', () => {
    it('shows loading indicator when card data is loading', async () => {
      setupMocks({ cardData: { loading: true, card: undefined } });

      const { toJSON } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toJSON()).toBeTruthy();
    });
  });

  describe('card activation', () => {
    /** The read is asked again meanwhile, and a member still in the activation goes on
     *  to their step once it answers. */
    it('shows the card once the activation read stalled, as before the flow', async () => {
      setupMocks({ activation: { isWaiting: true, isReadStalled: true } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Details')).toBeTruthy();
      expect(mockRedirectToActivation).not.toHaveBeenCalled();
    });

    it('waits for the activation before showing the card', async () => {
      setupMocks({ activation: { isWaiting: true } });

      const { queryByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('Details')).toBeNull();
      expect(mockRedirectToActivation).not.toHaveBeenCalled();
    });

    it('sends a member still in the activation on to their step', async () => {
      setupMocks({ activation: { isPending: true } });

      const { queryByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('Details')).toBeNull();
      expect(mockRedirectToActivation).toHaveBeenCalledTimes(1);
    });

    it('opens for a member whose activation is done', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Details')).toBeTruthy();
      expect(mockRedirectToActivation).not.toHaveBeenCalled();
      expect(mockUseCardActivation).toHaveBeenCalledWith(undefined);
    });
  });

  describe('empty states', () => {
    it('shows no card message when card is null', async () => {
      setupMocks({ cardData: { card: undefined, loading: false } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('No cards available')).toBeTruthy();
    });

    it('shows not usable message for canceled card', async () => {
      setupMocks({ cardData: { card: canceledCard, usableCard: undefined } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('This card is not currently available for use')).toBeTruthy();
    });
  });

  describe('active card rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toJSON()).toBeTruthy();
    });

    it('displays masked card number', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('•••• •••• •••• 4242')).toBeTruthy();
    });

    it('displays balance', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('150,000 SAT')).toBeTruthy();
      expect(getByText('~ $100.00')).toBeTruthy();
    });

    it('shows a loader, and no zero, while the balance is loading', async () => {
      setupMocks({
        balance: {
          balancePrimary: undefined,
          balanceSecondary: undefined,
          loading: true,
        },
      });

      const { getByTestId, queryByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByTestId('card-balance-loading')).toBeTruthy();
      expect(queryByText(/^0|SAT|\$0/)).toBeNull();
    });

    it('displays all action buttons', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Details')).toBeTruthy();
      expect(getByText('Freeze')).toBeTruthy();
      expect(getByText('Set limits')).toBeTruthy();
      expect(getByText('Statements')).toBeTruthy();
    });

    it('displays transactions title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Transactions')).toBeTruthy();
    });

    it('displays transaction date groups', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Today')).toBeTruthy();
      expect(getByText('Yesterday')).toBeTruthy();
    });

    it('displays transaction merchant names', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Coffee Shop')).toBeTruthy();
      expect(getByText('Grocery Store')).toBeTruthy();
      expect(getByText('Restaurant')).toBeTruthy();
    });

    it('displays transaction amounts', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('$5.50')).toBeTruthy();
      expect(getByText('$25.00')).toBeTruthy();
      expect(getByText('$42.00')).toBeTruthy();
    });

    it('displays add funds button', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Add funds')).toBeTruthy();
    });
  });

  describe('frozen card rendering', () => {
    it('renders frozen card state', async () => {
      setupMocks({ cardData: { card: lockedCard, usableCard: lockedCard } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Card frozen')).toBeTruthy();
      expect(getByText('Card is temporarily disabled')).toBeTruthy();
    });
  });

  describe('settings header', () => {
    it('sets headerRight with settings icon via navigation.setOptions', async () => {
      mockSetOptions.mockClear();

      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockSetOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          headerRight: expect.any(Function),
        }),
      );
    });
  });

  describe('action buttons interaction', () => {
    it('navigates to details screen', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Details'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardDetailsScreen');
    });

    it('navigates to limits screen', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Set limits'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardLimitsScreen');
    });

    it('navigates to statements screen', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Statements'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardStatementsScreen');
    });

    it('calls handleFreeze on freeze button press', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Freeze'));
      });

      expect(mockHandleFreeze).toHaveBeenCalledWith('card-1', CardStatus.Active);
    });

    it('calls handleFreeze with Locked status for frozen card', async () => {
      setupMocks({ cardData: { card: lockedCard, usableCard: lockedCard } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Freeze'));
      });

      expect(mockHandleFreeze).toHaveBeenCalledWith('card-1', CardStatus.Locked);
    });

    it('calls console.log on add funds press', async () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Add funds'));
      });

      expect(consoleSpy).toHaveBeenCalledWith('Add funds pressed');
      consoleSpy.mockRestore();
    });
  });

  describe('error handling', () => {
    it('shows toast on card error', async () => {
      setupMocks({
        cardData: {
          ...defaultCardData,
          error: new Error('Card fetch failed') as ReturnType<typeof mockUseCardData>['error'],
        },
      });

      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Card fetch failed' }),
      );
    });

    it('shows toast on balance error', async () => {
      setupMocks({
        balance: {
          ...defaultBalance,
          error: new Error('Balance failed') as ReturnType<typeof mockUseCardBalance>['error'],
        },
      });

      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Balance failed' }),
      );
    });

    it('shows no zero when the balance failed to load', async () => {
      setupMocks({
        balance: {
          balancePrimary: undefined,
          balanceSecondary: undefined,
          error: new Error('Balance failed') as ReturnType<typeof mockUseCardBalance>['error'],
        },
      });

      const { getByTestId, queryByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByTestId('card-balance-loading')).toBeTruthy();
      expect(queryByText(/^0|SAT|\$0/)).toBeNull();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Balance failed' }),
      );
    });
  });

  describe('scroll pagination', () => {
    it('renders fetchingMore state without crashing', async () => {
      setupMocks({ transactions: { fetchingMore: true } });

      const { toJSON } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toJSON()).toBeTruthy();
    });
  });

  describe('hook calls', () => {
    it('reads the Card Balance for a member with a card', async () => {
      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockUseCardBalance).toHaveBeenCalledWith({ skip: false });
    });

    it('passes card id to useCardTransactions', async () => {
      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockUseCardTransactions).toHaveBeenCalledWith('card-1');
    });

    it('passes undefined to hooks when no card', async () => {
      setupMocks({ cardData: { card: undefined, loading: false } });

      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockUseCardBalance).toHaveBeenCalledWith({ skip: true });
      expect(mockUseCardTransactions).toHaveBeenCalledWith(undefined);
    });
  });

  describe('empty transactions', () => {
    it('shows empty transactions message', async () => {
      setupMocks({ transactions: { transactions: [] } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('No transactions yet')).toBeTruthy();
    });
  });

  describe('complete user flow', () => {
    it('displays all screen sections for active card', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('•••• •••• •••• 4242')).toBeTruthy();
      expect(getByText('150,000 SAT')).toBeTruthy();
      expect(getByText('Details')).toBeTruthy();
      expect(getByText('Transactions')).toBeTruthy();
      expect(getByText('Coffee Shop')).toBeTruthy();
    });

    it('navigates to transaction details on press', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByText('Coffee Shop'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardTransactionDetailsScreen', {
        transactionId: 'tx-1',
        cardId: 'card-1',
      });
    });
  });
  describe('settings header button', () => {
    it('navigates to the card settings when the header button is pressed', async () => {
      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const { headerRight } = mockSetOptions.mock.calls[0][0];
      const header = await render(<ContextForScreen>{headerRight()}</ContextForScreen>);
      // Found by its name, as a screen reader or an E2E flow finds it: the icon has no text
      await fireEvent.press(header.getByLabelText('Card settings'));

      expect(mockNavigate).toHaveBeenCalledWith('cardSettingsScreen');
    });
  });

  describe('refetching transactions', () => {
    it('refetches transactions when the screen is focused', async () => {
      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('does not refetch while the screen is out of focus, and shows no spinner', async () => {
      mockIsFocused.mockReturnValue(false);
      setupMocks({ transactions: { loading: true } });

      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockRefetch).not.toHaveBeenCalled();
      expect(scrollViewOf(view).props.refreshControl.props.refreshing).toBe(false);
    });

    it('shows the refresh spinner while transactions load on a focused screen', async () => {
      setupMocks({ transactions: { loading: true } });

      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(scrollViewOf(view).props.refreshControl.props.refreshing).toBe(true);
    });

    it('refetches on pull to refresh', async () => {
      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});
      mockRefetch.mockClear();

      await act(async () => {
        await scrollViewOf(view).props.refreshControl.props.onRefresh();
      });

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading more on scroll', () => {
    const scrollEndEvent = (offsetY: number) => ({
      nativeEvent: {
        layoutMeasurement: { height: 800 },
        contentOffset: { y: offsetY },
        contentSize: { height: 2000 },
      },
    });

    it('loads more when the scroll stops within 300 of the bottom', async () => {
      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      // 2000 - 800 - 901 = 299 from the bottom
      await fireEvent(scrollViewOf(view), 'momentumScrollEnd', scrollEndEvent(901));

      expect(mockHandleLoadMore).toHaveBeenCalledTimes(1);
    });

    it('does not load more when the scroll stops 300 or more from the bottom', async () => {
      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await fireEvent(scrollViewOf(view), 'momentumScrollEnd', scrollEndEvent(900));

      expect(mockHandleLoadMore).not.toHaveBeenCalled();
    });

    it('shows a second spinner while fetching more', async () => {
      const idle = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      const idleSpinners = hostsOfType(idle, 'ActivityIndicator').length;
      await idle.unmount();

      setupMocks({ transactions: { fetchingMore: true } });
      const fetching = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});

      expect(hostsOfType(fetching, 'ActivityIndicator')).toHaveLength(idleSpinners + 1);
    });
  });

  describe('error toast deduplication', () => {
    const errorOf = (message: string) =>
      new Error(message) as ReturnType<typeof mockUseCardData>['error'];

    it('toasts a given error once across re-renders, and again after it clears', async () => {
      setupMocks({ cardData: { error: errorOf('Card fetch failed') } });

      const { rerender } = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      expect(mockToastShow).toHaveBeenCalledTimes(1);

      // A new Error object with the same message is not toasted again.
      setupMocks({ cardData: { error: errorOf('Card fetch failed') } });
      await rerender(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      expect(mockToastShow).toHaveBeenCalledTimes(1);

      setupMocks();
      await rerender(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});

      setupMocks({ cardData: { error: errorOf('Card fetch failed') } });
      await rerender(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      expect(mockToastShow).toHaveBeenCalledTimes(2);
    });

    it('prefers the card error over the balance error', async () => {
      setupMocks({
        cardData: { error: errorOf('Card fetch failed') },
        balance: { error: errorOf('Balance failed') as never },
      });

      await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Card fetch failed' }),
      );
    });
  });

  describe('loading', () => {
    it('shows only a spinner, no card content', async () => {
      setupMocks({ cardData: { loading: true, card: undefined } });

      const view = await render(
        <ContextForScreen>
          <CardDashboardScreen />
        </ContextForScreen>,
      );
      await act(async () => {});

      expect(hostsOfType(view, 'ActivityIndicator').length).toBeGreaterThan(0);
      expect(view.queryByText('No cards available')).toBeNull();
      expect(view.queryByText('Transactions')).toBeNull();
    });
  });
});
