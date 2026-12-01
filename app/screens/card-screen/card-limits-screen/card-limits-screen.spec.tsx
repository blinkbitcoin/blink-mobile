import { CardStatus, CardType } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardLimitsScreen } from '@app/screens/card-screen/card-limits-screen';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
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
jest.mock('@app/screens/card-screen/hooks/use-card-data', () => ({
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

const setupMocks = (overrides?: { cardData?: Partial<typeof defaultCardData> }) => {
  mockUseCardData.mockReturnValue({ ...defaultCardData, ...overrides?.cardData });
};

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

  describe('coming soon sections', () => {
    it('renders ATM limits and transaction types as disabled', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('Coming soon!')).toBeTruthy();
      expect(getByText('ATM withdrawal limits')).toBeTruthy();
      expect(getByText('Transaction types')).toBeTruthy();
      expect(getByText('Online purchases')).toBeTruthy();
      expect(getByText('Contactless payments')).toBeTruthy();
    });

    it('renders ATM limit inputs with helper texts', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('Daily ATM limits')).toBeTruthy();
      expect(getByText('Monthly ATM limit')).toBeTruthy();
      expect(getByText('Maximum ATM withdrawal per day')).toBeTruthy();
      expect(getByText('Maximum ATM withdrawal per month')).toBeTruthy();
    });

    it('renders transaction type switches', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardLimitsScreen />
        </ContextForScreen>,
      );
      expect(getByText('ATM withdrawals')).toBeTruthy();
    });
  });
});
