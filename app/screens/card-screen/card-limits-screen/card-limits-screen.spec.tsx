import { CardStatus, CardType, SpendingCategory, SpendingPeriod } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardLimitsScreen } from '@app/screens/card-screen/card-limits-screen';
import type {
  LimitSlot,
  LimitWindow,
  ToggleCategory,
} from '@app/screens/card-screen/card-limits-screen/hooks';
import { it } from '@jest/globals';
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

const mockUseCardSpendingControls = jest.fn();
jest.mock('@app/screens/card-screen/card-limits-screen/hooks/use-card-spending-controls', () => ({
  useCardSpendingControls: () => mockUseCardSpendingControls(),
}));

const SPENDING_DAILY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Daily,
};
const SPENDING_MONTHLY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Monthly,
};
const ATM_DAILY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Daily,
};
const ATM_MONTHLY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Monthly,
};

const slotKey = (slot: LimitSlot) => `${slot.category}:${slot.period}`;

const defaultWindows: Record<string, LimitWindow> = {
  [slotKey(SPENDING_DAILY)]: {
    spentCents: 12000,
    limitCents: 100000,
    maximumCents: 500000,
  },
  [slotKey(SPENDING_MONTHLY)]: {
    spentCents: 340000,
    limitCents: 500000,
    maximumCents: null,
  },
  [slotKey(ATM_DAILY)]: { spentCents: 0, limitCents: null, maximumCents: 100000 },
  [slotKey(ATM_MONTHLY)]: { spentCents: 2000, limitCents: 50000, maximumCents: 300000 },
};

const mockUpdateLimit = jest.fn();
const mockSetToggle = jest.fn();
const mockRetryControls = jest.fn();

const activeCard = {
  id: 'card-1',
  lastFour: '4242',
  status: CardStatus.Active,
  cardType: CardType.Virtual,
  createdAt: '2025-04-23T12:00:00Z',
};

const defaultCardData = {
  card: activeCard,
  loading: false,
  error: undefined,
  refetch: jest.fn(),
};

type ControlsState = {
  hasControls: boolean;
  isControlsLoading: boolean;
  hasControlsFailed: boolean;
  updatingLimit: LimitSlot | null;
  isSaving: boolean;
};

const setupMocks = (overrides?: {
  cardData?: Partial<typeof defaultCardData> & { card?: typeof activeCard };
  windows?: Record<string, LimitWindow>;
  togglesOff?: ReadonlyArray<ToggleCategory>;
  controls?: Partial<ControlsState>;
}) => {
  mockUseCardData.mockReturnValue({ ...defaultCardData, ...overrides?.cardData });
  const windows = { ...defaultWindows, ...overrides?.windows };
  const togglesOff = overrides?.togglesOff ?? [];
  mockUseCardSpendingControls.mockReturnValue({
    windowOf: (slot: LimitSlot) => windows[slotKey(slot)],
    isToggleEnabled: (category: ToggleCategory) => !togglesOff.includes(category),
    isSaving: false,
    hasControls: true,
    isControlsLoading: false,
    hasControlsFailed: false,
    retryControls: mockRetryControls,
    updatingLimit: null,
    updateLimit: mockUpdateLimit,
    setToggle: mockSetToggle,
    ...overrides?.controls,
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

  describe('the card', () => {
    it('shows a loader while the card loads', async () => {
      setupMocks({ cardData: { loading: true, card: undefined } });

      const { getByTestId } = await renderScreen();

      expect(getByTestId('activity-indicator')).toBeTruthy();
    });

    it('goes back when there is no card', async () => {
      setupMocks({ cardData: { card: undefined } });

      await renderScreen();

      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  describe('current limits', () => {
    it('shows the daily and monthly spending limits', async () => {
      const { getByText, getAllByText } = await renderScreen();

      expect(getByText('Current limits')).toBeTruthy();
      expect(getAllByText('$1,000').length).toBeGreaterThanOrEqual(1);
      expect(getAllByText('$5,000').length).toBeGreaterThanOrEqual(1);
    });

    it('shows No limit for a spending window without one', async () => {
      setupMocks({
        windows: {
          [slotKey(SPENDING_DAILY)]: {
            spentCents: 0,
            limitCents: null,
            maximumCents: null,
          },
        },
      });

      const { getByText } = await renderScreen();

      expect(getByText('No limit')).toBeTruthy();
    });
  });

  describe('limit fields', () => {
    it("shows each window's limit, and No limit for one without", async () => {
      const { getByLabelText } = await renderScreen();

      expect(getByLabelText('Daily spending').props.value).toBe('$1,000');
      expect(getByLabelText('Monthly spending limits').props.value).toBe('$5,000');
      const atmDaily = getByLabelText('Daily ATM limits');
      expect(atmDaily.props.value).toBe('');
      expect(atmDaily.props.placeholder).toBe('No limit');
      expect(getByLabelText('Monthly ATM limit').props.value).toBe('$500');
    });

    /** The windows are rolling, so each field says what was spent in the last 24 hours or
     *  the last 30 days, and the highest limit it takes when there is one. */
    it('says what was spent in each rolling window and its maximum', async () => {
      const { getByText } = await renderScreen();

      expect(getByText('Spent in the last 24 hours: $120 · Maximum $5,000')).toBeTruthy();
      expect(getByText('Spent in the last 30 days: $3,400')).toBeTruthy();
      expect(getByText('Spent in the last 24 hours: $0 · Maximum $1,000')).toBeTruthy();
      expect(getByText('Spent in the last 30 days: $20 · Maximum $3,000')).toBeTruthy();
    });

    it.each([
      ['Daily spending', SPENDING_DAILY, '2000'],
      ['Monthly spending limits', SPENDING_MONTHLY, '8000'],
      ['Daily ATM limits', ATM_DAILY, '300'],
      ['Monthly ATM limit', ATM_MONTHLY, ''],
    ])('saves %s for its window when the field loses focus', async (label, slot, typed) => {
      const { getByLabelText } = await renderScreen();

      const field = getByLabelText(label);
      await fireEvent.changeText(field, typed);
      await fireEvent(field, 'blur');

      expect(mockUpdateLimit).toHaveBeenCalledWith(slot, typed);
    });

    /** The field reads the saved limit back once it loses focus, so an amount that was not
     *  saved never stays on screen looking as if it were. */
    it('puts the saved limit back in a field whose amount was not saved', async () => {
      const { getByLabelText } = await renderScreen();

      const dailyField = getByLabelText('Daily ATM limits');
      await fireEvent(dailyField, 'focus');
      await fireEvent.changeText(dailyField, '100abc');
      await fireEvent(dailyField, 'blur');

      expect(mockUpdateLimit).toHaveBeenCalledWith(ATM_DAILY, '100abc');
      expect(getByLabelText('Daily ATM limits').props.value).toBe('');
    });

    /** While the save is out the field keeps what was typed and shows it as the amount it
     *  saves: a comma decimal reads as $350.5, not the $0 a plain number reading gives. */
    it('shows a comma amount as the amount it saves while the save is out', async () => {
      const { getByLabelText, rerender } = await renderScreen();
      const dailyField = getByLabelText('Daily ATM limits');
      await fireEvent(dailyField, 'focus');
      await fireEvent.changeText(dailyField, '350,50');

      setupMocks({ controls: { updatingLimit: ATM_DAILY, isSaving: true } });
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

    it('locks every limit while one of them saves, with the spinner on that one', async () => {
      setupMocks({ controls: { updatingLimit: SPENDING_MONTHLY, isSaving: true } });

      const { getByLabelText, getByTestId } = await renderScreen();

      for (const label of [
        'Daily spending',
        'Monthly spending limits',
        'Daily ATM limits',
        'Monthly ATM limit',
      ]) {
        expect(getByLabelText(label).props.editable).toBe(false);
      }
      expect(spinnersIn(getByTestId('monthly-limit-input'))).toHaveLength(1);
      expect(spinnersIn(getByTestId('daily-limit-input'))).toHaveLength(0);
      expect(spinnersIn(getByTestId('atm-monthly-limit-input'))).toHaveLength(0);
    });
  });

  describe('transaction types', () => {
    it('lists online purchases, ATM withdrawals and contactless payments, all live', async () => {
      const { getByText, getAllByRole, queryByText } = await renderScreen();

      expect(getByText('Transaction types')).toBeTruthy();
      const switches = getAllByRole('switch');
      expect(switches.map((row) => row.props.accessibilityLabel)).toEqual([
        'Online purchases',
        'ATM withdrawals',
        'Contactless payments',
      ]);
      for (const row of switches) {
        expect(row.props.accessibilityState.disabled).toBe(false);
      }
      expect(queryByText('Coming soon!')).toBeNull();
    });

    it.each([
      ['Online purchases', SpendingCategory.Online],
      ['ATM withdrawals', SpendingCategory.Atm],
      ['Contactless payments', SpendingCategory.Contactless],
    ])('turns %s off from its switch', async (name, category) => {
      const { getByRole } = await renderScreen();

      await fireEvent(getByRole('switch', { name }), 'press');

      expect(mockSetToggle).toHaveBeenCalledWith(category, false);
    });

    /** The card's setting changes only on a press the member completes. */
    it('saves nothing from a touch dragged away before it completes a press', async () => {
      const { getByRole } = await renderScreen();
      const online = getByRole('switch', { name: 'Online purchases' });

      await fireEvent(online, 'pressIn');
      await fireEvent(online, 'pressOut');

      expect(mockSetToggle).not.toHaveBeenCalled();
    });

    it('shows each switch the card turned off', async () => {
      setupMocks({ togglesOff: [SpendingCategory.Online, SpendingCategory.Contactless] });

      const { getByRole } = await renderScreen();

      const isChecked = (name: string) =>
        getByRole('switch', { name }).props.accessibilityState.checked;
      expect(isChecked('Online purchases')).toBe(false);
      expect(isChecked('ATM withdrawals')).toBe(true);
      expect(isChecked('Contactless payments')).toBe(false);
    });

    /** One save at a time: a save lost on the network hides every control until they
     *  are read again, so nothing typed or switched meanwhile is lost. */
    it('locks every switch and limit while a save is out', async () => {
      setupMocks({ controls: { isSaving: true } });

      const { getAllByRole, getByRole, getByLabelText } = await renderScreen();

      for (const row of getAllByRole('switch')) {
        expect(row.props.accessibilityState.disabled).toBe(true);
      }
      expect(getByLabelText('Daily spending').props.editable).toBe(false);
      await fireEvent(getByRole('switch', { name: 'Contactless payments' }), 'press');
      expect(mockSetToggle).not.toHaveBeenCalled();
    });
  });

  describe('loading and failure', () => {
    it('shows a loader, and no limits or switches, while the controls load', async () => {
      setupMocks({ controls: { hasControls: false, isControlsLoading: true } });

      const { getByTestId, queryByLabelText, queryByRole, queryByText } = await renderScreen();

      expect(getByTestId('limits-loading')).toBeTruthy();
      expect(queryByText('Current limits')).toBeNull();
      expect(queryByLabelText('Daily spending')).toBeNull();
      expect(queryByLabelText('Daily ATM limits')).toBeNull();
      expect(queryByRole('switch')).toBeNull();
    });

    /** Never "No limit" and switches on as if they were saved: the screen says it could
     *  not load them and offers to ask again. */
    it('shows the failure with a retry, and nothing else, when the controls fail to load', async () => {
      setupMocks({ controls: { hasControls: false, hasControlsFailed: true } });

      const { getByText, queryByLabelText, queryByRole, queryByTestId } = await renderScreen();

      expect(getByText('Could not load your card limits')).toBeTruthy();
      expect(queryByLabelText('Daily spending')).toBeNull();
      expect(queryByRole('switch')).toBeNull();
      expect(queryByTestId('limits-loading')).toBeNull();

      await fireEvent.press(getByText('Try Again'));

      expect(mockRetryControls).toHaveBeenCalledTimes(1);
    });
  });
});
