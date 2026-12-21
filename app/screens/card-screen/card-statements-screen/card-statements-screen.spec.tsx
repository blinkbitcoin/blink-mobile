import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardStatementsScreen } from '@app/screens/card-screen/card-statements-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
      View,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

jest.mock('react-native-modal', () => 'Modal');

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    feedbackEmailAddress: 'support@test.com',
  }),
}));

// What the screen hands the year selector is the contract under test: record the props of
// each render, then render the real selector with them.
const mockYearSelector = jest.fn();
jest.mock('@app/components/year-selector', () => {
  const actual = jest.requireActual('@app/components/year-selector');
  return {
    ...actual,
    YearSelector: (props: Record<string, unknown>) => {
      mockYearSelector(props);
      return jest.requireActual('react').createElement(actual.YearSelector, props);
    },
  };
});

/** The props of the most recent YearSelector render. */
const yearSelector = () => {
  expect(mockYearSelector).toHaveBeenCalled();
  return { props: mockYearSelector.mock.lastCall?.[0] };
};

const mockUseStatementsData = jest.fn();
jest.mock('@app/screens/card-screen/card-statements-screen/hooks/use-statements-data', () => ({
  useStatementsData: () => mockUseStatementsData(),
}));

const mockStatements = [
  {
    id: '2025-07',
    month: 'August',
    year: 2025,
    period: 'Aug 1 - Aug 30',
    transactionCount: 0,
    totalSpent: '$1,021.00',
    isCurrent: true,
  },
  {
    id: '2025-06',
    month: 'July',
    year: 2025,
    period: 'Jul 1 - Jul 30, 2025',
    transactionCount: 5,
    totalSpent: '$121.00',
    isCurrent: false,
  },
  {
    id: '2025-05',
    month: 'June',
    year: 2025,
    period: 'Jun 1 - Jun 30, 2025',
    transactionCount: 5,
    totalSpent: '$121.00',
    isCurrent: false,
  },
];

const mockYearOptions = [{ year: 2025, itemCount: 3 }];

const loadedReturn = {
  statements: mockStatements,
  yearOptions: mockYearOptions,
  currentYear: 2025,
  loading: false,
  error: undefined,
};

describe('CardStatementsScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    mockUseStatementsData.mockReturnValue(loadedReturn);
  });

  describe('loading state', () => {
    it('renders activity indicator when loading', async () => {
      mockUseStatementsData.mockReturnValue({
        ...loadedReturn,
        statements: [],
        yearOptions: [],
        loading: true,
      });

      const { getByTestId } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByTestId('activity-indicator')).toBeTruthy();
    });
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toJSON()).toBeTruthy();
    });

    it('displays year selector section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Select year')).toBeTruthy();
    });

    it('displays selected year', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const yearTexts = getAllByText('2025');
      expect(yearTexts.length).toBeGreaterThan(0);
    });

    it('displays current statement section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Current statement')).toBeTruthy();
    });

    it('displays statement period label', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Statement period')).toBeTruthy();
    });

    it('displays total spent label', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Total spent')).toBeTruthy();
    });

    it('displays current statement period value', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Aug 1 - Aug 30')).toBeTruthy();
    });

    it('displays current statement total spent value', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('$1,021.00')).toBeTruthy();
    });

    it('displays monthly statements section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Monthly statements')).toBeTruthy();
    });

    it('displays statement items', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('August 2025')).toBeTruthy();
      expect(getByText('July 2025')).toBeTruthy();
      expect(getByText('June 2025')).toBeTruthy();
    });

    it('displays about statements section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('About statements')).toBeTruthy();
    });

    it('displays support section', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Support')).toBeTruthy();
    });

    it('displays contact support text', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Contact Support')).toBeTruthy();
    });

    it('displays support email from remote config', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('support@test.com')).toBeTruthy();
    });

    it('hides current statement when none exists', async () => {
      mockUseStatementsData.mockReturnValue({
        ...loadedReturn,
        statements: loadedReturn.statements.filter((s) => !s.isCurrent),
      });

      const { queryByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('Current statement')).toBeNull();
    });
  });

  describe('interaction', () => {
    it('allows pressing contact support button', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const contactSupportButton = getByText('Contact Support');
      await act(async () => {
        await fireEvent.press(contactSupportButton);
      });

      expect(contactSupportButton).toBeTruthy();
    });
  });

  describe('statement items', () => {
    it('displays current statement with spent amount', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('August 2025')).toBeTruthy();
      expect(getByText('$1,021.00 spent')).toBeTruthy();
    });

    it('displays past statements with period and transactions', async () => {
      const { getByText, getAllByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('July 2025')).toBeTruthy();
      expect(getByText('Jul 1 - Jul 30, 2025')).toBeTruthy();
      const transactionTexts = getAllByText('5 transactions, $121.00 spent');
      expect(transactionTexts.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('year selector', () => {
    beforeEach(() => {
      mockYearSelector.mockClear();
    });

    it('labels each year with its statement count, or no statements for zero', async () => {
      await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const selector = yearSelector();
      expect(selector.props.years).toBe(mockYearOptions);
      expect(selector.props.selectedYear).toBe(2025);
      expect(selector.props.itemLabel(0)).toBe('No statements');
      expect(selector.props.itemLabel(3)).toBe('3 statements');
    });

    it('lists only the statements of the newly selected year', async () => {
      mockUseStatementsData.mockReturnValue({
        ...loadedReturn,
        statements: [
          ...mockStatements,
          {
            id: '2024-11',
            month: 'December',
            year: 2024,
            period: 'Dec 1 - Dec 31, 2024',
            transactionCount: 2,
            totalSpent: '$40.00',
            isCurrent: false,
          },
        ],
        yearOptions: [...mockYearOptions, { year: 2024, itemCount: 1 }],
      });

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <CardStatementsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('December 2024')).toBeNull();

      await act(async () => {
        yearSelector().props.onYearChange(2024);
      });

      expect(getByText('December 2024')).toBeTruthy();
      expect(getByText('2 transactions, $40.00 spent')).toBeTruthy();
      expect(queryByText('July 2025')).toBeNull();
      // The current statement card is independent of the selected year
      expect(getByText('Current statement')).toBeTruthy();
    });
  });
});
