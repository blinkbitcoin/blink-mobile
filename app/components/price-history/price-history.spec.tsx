import { PriceHistory } from '@app/components/price-history/price-history';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

const mockUseBtcPriceListQuery = jest.fn();
const mockFormatMoneyAmount = jest.fn();

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useBtcPriceListQuery: (args: unknown) => mockUseBtcPriceListQuery(args),
  };
});

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: (args: unknown) => mockFormatMoneyAmount(args),
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      PriceHistoryScreen: {
        satPrice: () => 'sat-price',
        last24Hours: () => 'Last 24 hours',
        lastWeek: () => 'Last week',
        lastMonth: () => 'Last month',
        lastYear: () => 'Last year',
        lastFiveYears: () => 'Last 5 years',
        oneDay: () => '1D',
        oneWeek: () => '1W',
        oneMonth: () => '1M',
        oneYear: () => '1Y',
        fiveYears: () => '5Y',
      },
    },
  }),
}));

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
  labelledTestProps: (label: string) => ({ testID: label }),
}));

jest.mock('victory-native', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  type CartesianChartProps = {
    children: (args: { points: { y: unknown[] } }) => React.ReactNode;
  };
  return {
    CartesianChart: ({ children }: CartesianChartProps) =>
      ReactActual.createElement(
        View,
        { testID: 'cartesian-chart' },
        children({ points: { y: [] } }),
      ),
    Line: () => null,
    useChartPressState: () => ({
      state: {
        x: { position: 'x-position' },
        y: { y: { value: { value: mockChartPress.y }, position: 'y-position' } },
      },
      isActive: mockChartPress.isActive,
    }),
  };
});

/** What the chart's press gesture reports: whether a finger is down, and the price under it. */
const mockChartPress = { isActive: false, y: 0 };

const mockCircle = jest.fn();
jest.mock('react-native-skia', () => ({
  Circle: (props: Record<string, unknown>) => {
    mockCircle(props);
    return null;
  },
}));

jest.mock('@app/components/atomic/blink-error-box', () => {
  const ReactActual = jest.requireActual('react');
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    BlinkErrorBox: ({ errorMessage }: { errorMessage: string }) =>
      ReactActual.createElement(RNText, { testID: 'error-box' }, errorMessage),
  };
});

jest.mock('react-native-reanimated', () => {
  const ReactActual = jest.requireActual('react');
  const { TextInput } = jest.requireActual('react-native');

  type Factory<T> = () => T;
  // Like Reanimated, later updates land on the UI thread after the commit, so a
  // read during render keeps returning the value from the first render.
  const useDerivedValue = <T,>(factory: Factory<T>) => {
    const ref: { current: { value: T } | null } = ReactActual.useRef(null);
    if (ref.current === null) ref.current = { value: factory() };
    return ref.current;
  };
  const useAnimatedProps = <T,>(factory: Factory<T>) => factory();

  type AnimatedComponentProps = {
    value?: string;
    style?: unknown;
    testID?: string;
  };

  const createAnimatedComponent = () => {
    const AnimatedComponent = (props: AnimatedComponentProps) =>
      ReactActual.createElement(TextInput, { ...props, editable: false });
    AnimatedComponent.displayName = 'MockAnimatedComponent';
    return AnimatedComponent;
  };

  return {
    __esModule: true,
    default: {
      createAnimatedComponent,
      addWhitelistedNativeProps: jest.fn(),
    },
    createAnimatedComponent,
    useDerivedValue,
    useAnimatedProps,
    addWhitelistedNativeProps: jest.fn(),
  };
});

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual('react');
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    makeStyles: (fn: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      fn({
        colors: {
          accent: '#fc5805',
          textOnBackground: '#000',
          error: '#f00',
          success: '#0f0',
          textDisabled: '#999',
          transparent: 'transparent',
        },
      }),
    useTheme: () => ({
      theme: {
        colors: {
          accent: '#fc5805',
          textOnBackground: '#000',
          error: '#f00',
          success: '#0f0',
          textDisabled: '#999',
          transparent: 'transparent',
        },
      },
    }),
    Text: ({
      children,
      style,
      testID,
    }: {
      children: React.ReactNode;
      style?: unknown;
      testID?: string;
    }) => ReactActual.createElement(RNText, { style, testID }, children),
  };
});

jest.mock('@rn-vui/base', () => {
  const ReactActual = jest.requireActual('react');
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    Button: ({
      title,
      onPress,
      buttonStyle,
      titleStyle,
    }: {
      title: string;
      onPress: () => void;
      buttonStyle: unknown;
      titleStyle: unknown;
    }) =>
      ReactActual.createElement(
        TouchableOpacity,
        { onPress, testID: `range-${title}`, style: buttonStyle },
        ReactActual.createElement(Text, { style: titleStyle }, title),
      ),
  };
});

const makePricePoint = (timestamp: number, base: number) => ({
  __typename: 'PricePoint' as const,
  timestamp,
  price: { base, offset: 4, currencyUnit: 'USDCENT' },
});

describe('PriceHistory', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockChartPress.isActive = false;
    mockChartPress.y = 0;
    mockFormatMoneyAmount.mockImplementation(
      ({ moneyAmount }: { moneyAmount: { amount: number } }) => `$${moneyAmount.amount.toFixed(2)}`,
    );
  });

  it('renders the latest price as the visible price text', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({
      loading: false,
      data: {
        btcPriceList: [
          makePricePoint(1700000000, 800_000_000),
          makePricePoint(1700100000, 1_000_000_000),
        ],
      },
    });

    const { getByTestId, getAllByDisplayValue } = await render(<PriceHistory />);

    // The wrapping View carries the satPrice testID; the AnimatedText sits inside.
    expect(getByTestId('sat-price')).toBeTruthy();

    // The latest price (base=1_000_000_000, offset=4 -> 100000) must reach the TextInput.
    expect(getAllByDisplayValue('$100000.00').length).toBeGreaterThan(0);
  });

  it('renders an empty price string while loading', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({ loading: true, data: undefined });

    const { getAllByDisplayValue } = await render(<PriceHistory />);

    expect(getAllByDisplayValue('').length).toBeGreaterThan(0);
  });

  it('keeps the latest price in the rendered text after the prices load on a mounted screen', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({ loading: true, data: undefined });

    const { rerender, getAllByDisplayValue } = await render(<PriceHistory />);

    mockUseBtcPriceListQuery.mockReturnValue({
      loading: false,
      data: {
        btcPriceList: [
          makePricePoint(1700000000, 800_000_000),
          makePricePoint(1700100000, 1_000_000_000),
        ],
      },
    });
    await rerender(<PriceHistory />);

    expect(getAllByDisplayValue('$100000.00').length).toBeGreaterThan(0);
  });

  it('still surfaces the latest price even when intermediate prices are null', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({
      loading: false,
      data: {
        btcPriceList: [
          makePricePoint(1700000000, 500_000_000),
          null,
          makePricePoint(1700100000, 1_200_000_000),
        ],
      },
    });

    const { getAllByDisplayValue } = await render(<PriceHistory />);

    // 1_200_000_000 / 10^4 = 120000
    expect(getAllByDisplayValue('$120000.00').length).toBeGreaterThan(0);
  });

  const twoPoints = (start: number, end: number) => ({
    loading: false,
    data: {
      btcPriceList: [makePricePoint(1700000000, start), makePricePoint(1700100000, end)],
    },
  });

  it("asks for the last day's prices, uncached, by default", async () => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

    const { getByTestId } = await render(<PriceHistory />);

    expect(mockUseBtcPriceListQuery).toHaveBeenCalledWith({
      fetchPolicy: 'no-cache',
      variables: { range: 'ONE_DAY' },
    });
    expect(getByTestId('range')).toHaveTextContent('25.00% Last 24 hours');
  });

  it('shows a rise over the range as a green percentage', async () => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

    const { getByText } = await render(<PriceHistory />);

    expect(getByText(/^25\.00%/)).toHaveStyle({ color: '#0f0', fontFamily: fonts.bold });
  });

  it('shows a fall over the range as a red percentage', async () => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(1_000_000_000, 800_000_000));

    const { getByText } = await render(<PriceHistory />);

    expect(getByText(/^-20\.00%/)).toHaveStyle({ color: '#f00' });
  });

  it('shows a flat 0.00% in red when there are no prices to compare', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({
      loading: false,
      data: { btcPriceList: [] },
    });

    const { getByText } = await render(<PriceHistory />);

    // A flat price reads as red: only a strict rise is coloured green.
    expect(getByText(/^0\.00%/)).toHaveStyle({ color: '#f00' });
  });

  it('shows a spinner instead of the chart while loading', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({ loading: true, data: undefined });

    const { queryByTestId } = await render(<PriceHistory />);

    expect(queryByTestId('cartesian-chart')).toBeNull();
    expect(queryByTestId('range')).toBeNull();
  });

  it('keeps the spinner while a refetch is loading over old data', async () => {
    mockUseBtcPriceListQuery.mockReturnValue({
      ...twoPoints(800_000_000, 1_000_000_000),
      loading: true,
    });

    const { queryByTestId } = await render(<PriceHistory />);

    expect(queryByTestId('cartesian-chart')).toBeNull();
  });

  it('draws the chart once prices have loaded, with no tooltip while idle', async () => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

    const { getByTestId } = await render(<PriceHistory />);

    expect(getByTestId('cartesian-chart')).toBeTruthy();
    expect(mockCircle).not.toHaveBeenCalled();
  });

  it("shows the query's error message", async () => {
    mockUseBtcPriceListQuery.mockReturnValue({
      loading: false,
      data: undefined,
      error: new Error('price service down'),
    });

    const { getByTestId } = await render(<PriceHistory />);

    expect(getByTestId('error-box')).toHaveTextContent('price service down');
  });

  it.each([
    ['1W', 'ONE_WEEK', 'Last week'],
    ['1M', 'ONE_MONTH', 'Last month'],
    ['1Y', 'ONE_YEAR', 'Last year'],
    ['5Y', 'FIVE_YEARS', 'Last 5 years'],
    ['1D', 'ONE_DAY', 'Last 24 hours'],
  ])('switches to the %s range and labels it', async (button, range, label) => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));
    const { getByTestId } = await render(<PriceHistory />);

    // Start from another range so pressing 1D is a real change too.
    await fireEvent.press(getByTestId(button === '1D' ? 'range-1W' : 'range-1D'));
    await fireEvent.press(getByTestId(`range-${button}`));

    expect(mockUseBtcPriceListQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      variables: { range },
    });
    expect(getByTestId('range')).toHaveTextContent(`25.00% ${label}`);
  });

  it('highlights only the selected range button', async () => {
    mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));
    const { getByTestId, getByText } = await render(<PriceHistory />);

    await fireEvent.press(getByTestId('range-1M'));

    expect(getByTestId('range-1M')).toHaveStyle({ backgroundColor: '#fc5805' });
    expect(getByTestId('range-1D')).toHaveStyle({ backgroundColor: 'transparent' });
    expect(getByText('1D')).toHaveStyle({ color: '#999' });
    expect(getByText('1M')).not.toHaveStyle({ color: '#999' });
  });

  describe('while the chart is pressed', () => {
    /** The finger's price and time reach the inputs through animated props, on the UI
     *  thread; the rendered value stays the resting text. */
    const scrubbedTexts = () =>
      screen.container
        .queryAll((node) => node.type === 'TextInput')
        .map((node) => (node.props.animatedProps as { text: string }).text);

    beforeEach(() => {
      mockChartPress.isActive = true;
    });

    it('shows the price and time under the finger instead of the range summary', async () => {
      mockChartPress.y = 80_000;
      mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

      const { queryByTestId } = await render(<PriceHistory />);

      const expectedTime = new Date(1700000000 * 1000).toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      expect(scrubbedTexts()).toEqual(['$80000.00', expectedTime]);
      expect(queryByTestId('range')).toBeNull();
    });

    it('marks the pressed point with a primary-coloured dot', async () => {
      mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

      await render(<PriceHistory />);

      expect(mockCircle).toHaveBeenCalledWith(
        expect.objectContaining({
          cx: 'x-position',
          cy: 'y-position',
          r: 8,
          color: '#fc5805',
        }),
      );
    });

    it('shows blank price and time when no point matches the finger', async () => {
      mockChartPress.y = 12345;
      mockUseBtcPriceListQuery.mockReturnValue(twoPoints(800_000_000, 1_000_000_000));

      await render(<PriceHistory />);

      expect(scrubbedTexts()).toEqual(['', '']);
    });
  });
});
