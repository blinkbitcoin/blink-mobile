import { CardStatus, CardType, SpendingPeriod } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardLimitsScreen } from '@app/screens/card-screen/card-limits-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import type { TestInstance as ReactTestInstance } from 'test-renderer';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    getCurrencySymbol: ({ currency }: { currency: string }) => {
      const symbols: Record<string, string> = {
        USD: '$',
        EUR: '€',
      };
      return symbols[currency] || currency;
    },
    getFractionDigits: ({ currency }: { currency: string }) => {
      const digits: Record<string, number> = {
        USD: 2,
        EUR: 2,
      };
      return digits[currency] ?? 2;
    },
    currencyInfo: {},
  }),
}));

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      goBack: mockGoBack,
    }),
  };
});

const mockUseCardData = jest.fn();
jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

const mockHandleUpdateDailyLimit = jest.fn();
const mockHandleUpdateMonthlyLimit = jest.fn();
jest.mock('@app/screens/card-screen/card-limits-screen/hooks/use-card-limits', () => ({
  useCardLimits: () => ({
    handleUpdateDailyLimit: mockHandleUpdateDailyLimit,
    handleUpdateMonthlyLimit: mockHandleUpdateMonthlyLimit,
    updatingField: null,
  }),
}));

const mockUseCardAtmControls = jest.fn();
jest.mock('@app/screens/card-screen/card-limits-screen/hooks/use-card-atm-controls', () => ({
  useCardAtmControls: () => mockUseCardAtmControls(),
}));

const mockHandleUpdateAtmDailyLimit = jest.fn();
const mockHandleUpdateAtmMonthlyLimit = jest.fn();
const mockHandleToggleAtm = jest.fn();
const mockRetryAtmControls = jest.fn();
const defaultAtmControls = {
  atmDailyLimitCents: null,
  atmMonthlyLimitCents: 50000,
  isAtmEnabled: true,
  hasAtmControls: true,
  isAtmControlsLoading: false,
  hasAtmControlsFailed: false,
  retryAtmControls: mockRetryAtmControls,
  updatingAtmLimit: null,
  isTogglingAtm: false,
  handleUpdateAtmDailyLimit: mockHandleUpdateAtmDailyLimit,
  handleUpdateAtmMonthlyLimit: mockHandleUpdateAtmMonthlyLimit,
  handleToggleAtm: mockHandleToggleAtm,
};

const activeCard: {
  id: string;
  lastFour: string;
  status: CardStatus;
  cardType: CardType;
  createdAt: string;
  dailyLimitCents: number | null;
  monthlyLimitCents: number | null;
} = {
  id: 'card-1',
  lastFour: '4242',
  status: CardStatus.Active,
  cardType: CardType.Virtual,
  createdAt: '2025-04-23T12:00:00Z',
  dailyLimitCents: 100000,
  monthlyLimitCents: 500000,
};

const defaultCardData = {
  card: activeCard,
  loading: false,
  error: undefined,
  refetch: jest.fn(),
};

type AtmControls = Omit<
  typeof defaultAtmControls,
  'atmDailyLimitCents' | 'atmMonthlyLimitCents' | 'updatingAtmLimit'
> & {
  atmDailyLimitCents: number | null;
  atmMonthlyLimitCents: number | null;
  updatingAtmLimit: SpendingPeriod | null;
};

const setupMocks = (overrides?: {
  cardData?: Partial<typeof defaultCardData>;
  atmControls?: Partial<AtmControls>;
}) => {
  mockUseCardData.mockReturnValue({ ...defaultCardData, ...overrides?.cardData });
  mockUseCardAtmControls.mockReturnValue({
    ...defaultAtmControls,
    ...overrides?.atmControls,
  });
};

const renderScreen = () =>
  render(
    <ContextForScreen>
      <CardLimitsScreen />
    </ContextForScreen>,
  );

/** RNTL 14 renders host elements only, so the field's spinner is found by its host type. */
const spinnersIn = (field: ReactTestInstance) =>
  field.queryAll((node) => node.type === 'ActivityIndicator');

describe('CardLimitsScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    setupMocks();
  });

  describe('loading state', () => {
    it('renders loading indicator when card data is loading', async () => {
      setupMocks({ cardData: { loading: true, card: undefined } });
      const { getByTestId } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByTestId('activity-indicator')).toBeTruthy();
    });
  });

  describe('no card', () => {
    it('navigates back when no card is available', async () => {
      setupMocks({ cardData: { card: undefined } });
      await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  describe('current limits display', () => {
    it('displays daily spending limit formatted from cents', async () => {
      const { getByText, getAllByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('Current limits')).toBeTruthy();
      expect(getAllByText('$1,000').length).toBeGreaterThanOrEqual(1);
    });

    it('displays monthly spending limit formatted from cents', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getAllByText('$5,000').length).toBeGreaterThanOrEqual(1);
    });

    it("displays 'No limit' when daily limit is null", async () => {
      setupMocks({
        cardData: { card: { ...activeCard, dailyLimitCents: null } },
      });
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getAllByText('No limit').length).toBeGreaterThanOrEqual(1);
    });

    it("displays 'No limit' when monthly limit is null", async () => {
      setupMocks({
        cardData: { card: { ...activeCard, monthlyLimitCents: null } },
      });
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getAllByText('No limit').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('spending limits section', () => {
    it('renders spending limits section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('Spending limits')).toBeTruthy();
    });

    it('renders daily and monthly limit inputs', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getAllByText('Daily spending').length).toBeGreaterThanOrEqual(1);
      expect(getAllByText('Monthly spending limits').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('spending limits interaction', () => {
    it('calls handleUpdateDailyLimit when daily field loses focus with a new value', async () => {
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      const dailyField = getByLabelText('Daily spending');
      await fireEvent.changeText(dailyField, '2000');
      await fireEvent(dailyField, 'blur');
      expect(mockHandleUpdateDailyLimit).toHaveBeenCalledWith('2000');
    });

    it('does not call handleUpdateDailyLimit when value is unchanged on blur', async () => {
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      await fireEvent(getByLabelText('Daily spending'), 'blur');
      expect(mockHandleUpdateDailyLimit).not.toHaveBeenCalled();
    });

    it('leaves an emptied spending field alone where no limit is set', async () => {
      setupMocks({ cardData: { card: { ...activeCard, dailyLimitCents: null } } });
      const { getByLabelText } = await renderScreen();
      const dailyField = getByLabelText('Daily spending');
      await fireEvent.changeText(dailyField, '');
      await fireEvent(dailyField, 'blur');
      expect(mockHandleUpdateDailyLimit).not.toHaveBeenCalled();
    });

    it('does not save again a spending limit typed with a comma that matches the saved one', async () => {
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      const monthlyField = getByLabelText('Monthly spending limits');
      await fireEvent.changeText(monthlyField, '5000,00');
      await fireEvent(monthlyField, 'blur');
      expect(mockHandleUpdateMonthlyLimit).not.toHaveBeenCalled();
    });

    it('calls handleUpdateMonthlyLimit when monthly field loses focus with a new value', async () => {
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      const monthlyField = getByLabelText('Monthly spending limits');
      await fireEvent.changeText(monthlyField, '8000');
      await fireEvent(monthlyField, 'blur');
      expect(mockHandleUpdateMonthlyLimit).toHaveBeenCalledWith('8000');
    });

    it('does not call handleUpdateMonthlyLimit when value is unchanged on blur', async () => {
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      await fireEvent(getByLabelText('Monthly spending limits'), 'blur');
      expect(mockHandleUpdateMonthlyLimit).not.toHaveBeenCalled();
    });

    it('treats a missing limit as zero when deciding whether a blur changed it', async () => {
      setupMocks({
        cardData: {
          card: { ...activeCard, dailyLimitCents: null, monthlyLimitCents: null },
        },
      });
      const { getByLabelText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      const dailyField = getByLabelText('Daily spending');
      const monthlyField = getByLabelText('Monthly spending limits');

      await fireEvent(dailyField, 'blur');
      await fireEvent(monthlyField, 'blur');
      expect(mockHandleUpdateDailyLimit).not.toHaveBeenCalled();
      expect(mockHandleUpdateMonthlyLimit).not.toHaveBeenCalled();

      await fireEvent.changeText(dailyField, '50');
      await fireEvent(dailyField, 'blur');
      await fireEvent.changeText(monthlyField, '75');
      await fireEvent(monthlyField, 'blur');
      expect(mockHandleUpdateDailyLimit).toHaveBeenCalledWith('50');
      expect(mockHandleUpdateMonthlyLimit).toHaveBeenCalledWith('75');
    });

    it('saves spending limits for a card that has none yet', async () => {
      setupMocks({
        cardData: {
          card: { ...activeCard, dailyLimitCents: null, monthlyLimitCents: null },
        },
      });
      const { getByLabelText } = await renderScreen();

      const dailyField = getByLabelText('Daily spending');
      await fireEvent.changeText(dailyField, '150');
      await fireEvent(dailyField, 'blur');
      const monthlyField = getByLabelText('Monthly spending limits');
      await fireEvent.changeText(monthlyField, '900');
      await fireEvent(monthlyField, 'blur');

      expect(mockHandleUpdateDailyLimit).toHaveBeenCalledWith('150');
      expect(mockHandleUpdateMonthlyLimit).toHaveBeenCalledWith('900');
    });

    it('displays helper texts for limit inputs', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('Maximum amount you can spend per day')).toBeTruthy();
      expect(getByText('Maximum amount you can spend per month')).toBeTruthy();
    });
  });

  describe('ATM controls', () => {
    it('loads the ATM controls on their own, with the spending limits usable', async () => {
      setupMocks({ atmControls: { hasAtmControls: false, isAtmControlsLoading: true } });

      const { getByTestId, queryByLabelText, getByLabelText } = await renderScreen();

      expect(getByTestId('atm-controls-loading')).toBeTruthy();
      expect(queryByLabelText('Daily ATM limits')).toBeNull();
      expect(getByLabelText('Daily spending').props.editable).toBe(true);
    });

    it('shows the ATM limit inputs with their helper texts', async () => {
      const { getByText } = await renderScreen();

      expect(getByText('ATM withdrawal limits')).toBeTruthy();
      expect(getByText('Maximum ATM withdrawal per day')).toBeTruthy();
      expect(getByText('Maximum ATM withdrawal per month')).toBeTruthy();
    });

    it('shows No limit for an unset ATM limit and the amount of a set one', async () => {
      const { getByLabelText } = await renderScreen();

      const dailyField = getByLabelText('Daily ATM limits');
      expect(dailyField.props.value).toBe('');
      expect(dailyField.props.placeholder).toBe('No limit');
      expect(getByLabelText('Monthly ATM limit').props.value).toBe('$500');
    });

    it('saves the daily ATM limit when its field loses focus', async () => {
      const { getByLabelText } = await renderScreen();

      const dailyField = getByLabelText('Daily ATM limits');
      await fireEvent.changeText(dailyField, '300');
      await fireEvent(dailyField, 'blur');

      expect(mockHandleUpdateAtmDailyLimit).toHaveBeenCalledWith('300');
    });

    /** The field reads the saved limit back once it loses focus, so an amount that was not
     *  saved never stays on screen looking as if it were. */
    it('puts the saved limit back in a field whose amount was not saved', async () => {
      const { getByLabelText } = await renderScreen();

      const dailyField = getByLabelText('Daily ATM limits');
      await fireEvent(dailyField, 'focus');
      await fireEvent.changeText(dailyField, '100abc');
      await fireEvent(dailyField, 'blur');

      expect(mockHandleUpdateAtmDailyLimit).toHaveBeenCalledWith('100abc');
      expect(getByLabelText('Daily ATM limits').props.value).toBe('');
    });

    /** While the save is out the field keeps what was typed and shows it as the amount it
     *  saves: a comma decimal reads as $350.5, not the $0 a plain number reading gives. */
    it('shows a comma amount as the amount it saves while the save is out', async () => {
      const { getByLabelText, rerender } = await renderScreen();
      const dailyField = getByLabelText('Daily ATM limits');
      await fireEvent(dailyField, 'focus');
      await fireEvent.changeText(dailyField, '350,50');

      setupMocks({ atmControls: { updatingAtmLimit: SpendingPeriod.Daily } });
      await rerender(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      /** Called on the input itself: the testing library skips events on a field that is
       *  no longer editable, while the device still reports the focus leaving it. */
      await act(() => {
        getByLabelText('Daily ATM limits').props.onBlur();
      });

      expect(getByLabelText('Daily ATM limits').props.value).toBe('$350.5');
    });

    it('saves the monthly ATM limit when its field loses focus', async () => {
      const { getByLabelText } = await renderScreen();

      const monthlyField = getByLabelText('Monthly ATM limit');
      await fireEvent.changeText(monthlyField, '');
      await fireEvent(monthlyField, 'blur');

      expect(mockHandleUpdateAtmMonthlyLimit).toHaveBeenCalledWith('');
    });

    it('turns ATM withdrawals off from its switch', async () => {
      const { getByRole } = await renderScreen();

      await fireEvent(getByRole('switch', { name: 'ATM withdrawals' }), 'pressIn');

      expect(mockHandleToggleAtm).toHaveBeenCalledWith(false);
    });

    it('shows ATM withdrawals as off when the card turned them off', async () => {
      setupMocks({ atmControls: { isAtmEnabled: false } });

      const { getByRole } = await renderScreen();

      expect(
        getByRole('switch', { name: 'ATM withdrawals' }).props.accessibilityState.checked,
      ).toBe(false);
    });

    it('locks both ATM limits while one of them saves', async () => {
      setupMocks({ atmControls: { updatingAtmLimit: SpendingPeriod.Daily } });

      const { getByLabelText, getByTestId } = await renderScreen();

      expect(getByLabelText('Daily ATM limits').props.editable).toBe(false);
      expect(getByLabelText('Monthly ATM limit').props.editable).toBe(false);
      expect(spinnersIn(getByTestId('atm-daily-limit-input'))).toHaveLength(1);
      expect(spinnersIn(getByTestId('atm-monthly-limit-input'))).toHaveLength(0);
    });

    it('shows the monthly ATM limit as the one saving', async () => {
      setupMocks({ atmControls: { updatingAtmLimit: SpendingPeriod.Monthly } });

      const { getByTestId } = await renderScreen();

      expect(spinnersIn(getByTestId('atm-monthly-limit-input'))).toHaveLength(1);
      expect(spinnersIn(getByTestId('atm-daily-limit-input'))).toHaveLength(0);
    });

    it('locks the ATM switch while it saves', async () => {
      setupMocks({ atmControls: { isTogglingAtm: true } });

      const { getByRole } = await renderScreen();

      const atmSwitch = getByRole('switch', { name: 'ATM withdrawals' });
      await fireEvent(atmSwitch, 'pressIn');

      expect(atmSwitch.props.accessibilityState.disabled).toBe(true);
      expect(mockHandleToggleAtm).not.toHaveBeenCalled();
    });

    /** Never the switch and "No limit" as if they were saved: the section says it could
     *  not load them and offers to ask again. */
    it('shows the failure with a retry, and no ATM controls, when they fail to load', async () => {
      setupMocks({ atmControls: { hasAtmControls: false, hasAtmControlsFailed: true } });

      const { getByText, queryByRole, queryByLabelText, queryByTestId } = await renderScreen();

      expect(getByText('Could not load your ATM limits')).toBeTruthy();
      expect(queryByRole('switch', { name: 'ATM withdrawals' })).toBeNull();
      expect(queryByLabelText('Daily ATM limits')).toBeNull();
      expect(queryByLabelText('Monthly ATM limit')).toBeNull();
      expect(queryByTestId('atm-controls-loading')).toBeNull();

      await fireEvent.press(getByText('Try Again'));

      expect(mockRetryAtmControls).toHaveBeenCalledTimes(1);
    });
  });

  describe('transaction types', () => {
    it('lists online purchases, ATM withdrawals and contactless payments in that order', async () => {
      const { getByText, getAllByRole } = await renderScreen();

      expect(getByText('Transaction types')).toBeTruthy();
      expect(getAllByRole('switch').map((row) => row.props.accessibilityLabel)).toEqual([
        'Online purchases',
        'ATM withdrawals',
        'Contactless payments',
      ]);
    });

    it('keeps online and contactless payments coming soon, their switches locked', async () => {
      const { getAllByText, getByRole } = await renderScreen();

      expect(getAllByText('Coming soon!')).toHaveLength(2);
      expect(
        getByRole('switch', { name: 'Online purchases' }).props.accessibilityState.disabled,
      ).toBe(true);
      expect(
        getByRole('switch', { name: 'Contactless payments' }).props.accessibilityState.disabled,
      ).toBe(true);
      expect(
        getByRole('switch', { name: 'ATM withdrawals' }).props.accessibilityState.disabled,
      ).toBe(false);
    });

    it('keeps the coming soon rows while the ATM controls load', async () => {
      setupMocks({ atmControls: { hasAtmControls: false, isAtmControlsLoading: true } });

      const { getAllByRole } = await renderScreen();

      expect(getAllByRole('switch').map((row) => row.props.accessibilityLabel)).toEqual([
        'Online purchases',
        'Contactless payments',
      ]);
    });
  });
});
