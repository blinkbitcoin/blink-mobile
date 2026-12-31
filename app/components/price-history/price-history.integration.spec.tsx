import { PriceHistory } from '@app/components/price-history';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { configureReanimatedLogger } from 'react-native-reanimated';

/**
 * The real price chart under a press: victory-native and its press handling are the real
 * ones, driven through the pan gesture the chart builds. Only the drawing (Skia) and the
 * native gesture detector are replaced.
 */

const mockUseBtcPriceListQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useBtcPriceListQuery: () => mockUseBtcPriceListQuery(),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `$${moneyAmount.amount}`,
  }),
}));

type Touch = { id: number; x: number; y: number };
type TouchEvent = { numberOfTouches: number; allTouches: Touch[]; changedTouches: Touch[] };
type Handlers = Partial<Record<string, (event?: unknown, manager?: unknown) => void>>;
type ChartGesture = { handlers?: Handlers; toGestureArray?: () => ChartGesture[] };

let mockGesture: ChartGesture | undefined;
jest.mock('react-native-gesture-handler', () => {
  const GestureDetector = (props: { gesture: ChartGesture; children: React.ReactNode }) => {
    mockGesture = props.gesture;
    return props.children;
  };
  // Inherited, not spread: reading every export warns about the deprecated ones.
  return Object.create(jest.requireActual('react-native-gesture-handler'), {
    GestureDetector: { value: GestureDetector },
  });
});

jest.mock('react-native-skia', () => {
  const { View } = jest.requireActual('react-native');
  const pathBuilder: unknown = new Proxy({}, { get: () => () => pathBuilder });
  const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => children,
    Group: ({ children }: { children: React.ReactNode }) => children,
    Line: () => null,
    Path: () => null,
    Text: () => null,
    Circle: () => <View testID="selected-point" />,
    Skia: {
      Path: { Make: () => pathBuilder },
      PathBuilder: { Make: () => pathBuilder },
      XYWHRect: rect,
    },
    rect,
    vec: (x: number, y: number) => ({ x, y }),
  };
});

const CHART_LAYOUT = { x: 0, y: 0, width: 300, height: 200 };

const priceList = (...amounts: number[]) => ({
  loading: false,
  data: {
    btcPriceList: amounts.map((amount, index) => ({
      __typename: 'PricePoint',
      timestamp: 1_700_000_000 + index * 3600,
      price: { __typename: 'Price', base: amount, offset: 0, currencyUnit: 'USDCENT' },
    })),
  },
});

const touchAt = (x: number): TouchEvent => {
  const touch = { id: 1, x, y: 100 };
  return { numberOfTouches: 1, allTouches: [touch], changedTouches: [touch] };
};

const nextFrames = () => new Promise<void>((resolve) => setTimeout(resolve, 50));

const send = async (name: string, event?: unknown) => {
  const gestures = mockGesture?.toGestureArray?.() ?? [];
  await act(async () => {
    for (const gesture of gestures) gesture.handlers?.[name]?.(event, { activate: () => {} });
  });
  // The press renders the screen, and that render updates the animated values again.
  await act(nextFrames);
  await act(nextFrames);
};

const Chart = () => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">
      <PriceHistory />
    </TypesafeI18n>
  </ThemeProvider>
);

const renderChart = async () => {
  const view = await render(<Chart />);
  const [layoutTarget] = view.container.queryAll(
    (node) => typeof node.props.onLayout === 'function',
  );
  await act(async () => {
    fireEvent(layoutTarget, 'layout', { nativeEvent: { layout: CHART_LAYOUT } });
  });
  return view;
};

/** The price goes to the native text input as an animated prop, not through a render. */
const shownPrice = (): unknown => {
  const [priceInput] = screen.container.queryAll((node) => 'jestAnimatedProps' in node.props);
  return priceInput.props.jestAnimatedProps.value.text ?? priceInput.props.value;
};

const pressAt = async (x: number) => {
  await send('onTouchesDown', touchAt(x));
  await send('onStart', touchAt(x));
};

describe('PriceHistory (integration: real chart)', () => {
  beforeAll(() => {
    loadLocale('en');
    // The screen reads its shared values while rendering, on purpose.
    configureReanimatedLogger({ strict: false });
  });

  beforeEach(() => {
    mockGesture = undefined;
    mockUseBtcPriceListQuery.mockImplementation(() => priceList(100, 200, 300, 400));
  });

  it('shows the price under the finger while the chart is held', async () => {
    await renderChart();
    expect(shownPrice()).toBe('$400');

    await pressAt(0);

    expect(shownPrice()).toBe('$100');
    expect(screen.getByTestId('selected-point')).toBeTruthy();
  });

  it('follows the finger and goes back to the latest price on release', async () => {
    await renderChart();
    await pressAt(0);

    await send('onTouchesMove', touchAt(100));
    expect(shownPrice()).toBe('$200');

    await send('onTouchesMove', touchAt(200));
    expect(shownPrice()).toBe('$300');

    await send('onEnd');
    await send('onFinalize');
    expect(shownPrice()).toBe('$400');
    expect(screen.queryByTestId('selected-point')).toBeNull();
  });

  /** The screen builds a new list of the same prices each time it renders. */
  it('keeps the point when the screen renders again', async () => {
    const view = await renderChart();
    await pressAt(0);

    await view.rerender(<Chart />);

    expect(shownPrice()).toBe('$100');
    expect(screen.getByTestId('selected-point')).toBeTruthy();
  });

  it('shows the new price at the finger when prices arrive while the chart is held', async () => {
    const view = await renderChart();
    await pressAt(0);
    expect(shownPrice()).toBe('$100');

    mockUseBtcPriceListQuery.mockImplementation(() => priceList(150, 200, 300, 450));
    await view.rerender(<Chart />);
    await act(nextFrames);

    expect(shownPrice()).toBe('$150');
    expect(screen.getByTestId('selected-point')).toBeTruthy();

    await send('onEnd');
    await send('onFinalize');
    expect(shownPrice()).toBe('$450');
  });
});
