import { QRCarousel } from '@app/components/qr-carousel';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Text, View } from 'react-native';
import type { CarouselPanGesture } from 'react-native-reanimated-carousel';

/** Mocked at the module the index re-exports: spreading `react-native` itself pulls in the
 *  whole index eagerly and the dev-menu TurboModule throws under jest. */
const mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

/** What the carousel was asked to be, so a test can read the size back. */
const mockCarouselProps: {
  width?: number;
  height?: number;
  onSnapToItem?: (index: number) => void;
  onConfigurePanGesture?: (gesture: CarouselPanGesture) => void;
  ref?: React.Ref<never>;
} = {};

jest.mock('@rn-vui/themed', () => ({
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      factory({ colors: { background: '#bg' } }),
}));

const mockInterpolate = jest.fn((value: number) => Math.abs(value) / 2);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
    interpolate: (...args: [number]) => mockInterpolate(...args),
    useAnimatedStyle: (worklet: () => object) => worklet(),
  };
});

jest.mock('react-native-reanimated-carousel', () => {
  const { View: RNView } = jest.requireActual('react-native');
  const React = jest.requireActual('react');

  type CarouselProps = {
    data: number[];
    renderItem: (info: {
      index: number;
      relativeProgress: { value: number };
    }) => React.ReactElement;
    onSnapToItem: (index: number) => void;
    onConfigurePanGesture?: (gesture: CarouselPanGesture) => void;
    style: { width: number; height: number };
  };

  const Carousel = React.forwardRef((props: CarouselProps, _ref: React.Ref<never>) => {
    mockCarouselProps.width = props.style.width;
    mockCarouselProps.height = props.style.height;
    mockCarouselProps.onSnapToItem = props.onSnapToItem;
    mockCarouselProps.onConfigurePanGesture = props.onConfigurePanGesture;
    mockCarouselProps.ref = _ref;
    return (
      <RNView testID="carousel">
        {props.data.map((_, index: number) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: mock carousel mirrors the library's positional slots; items carry no stable id
          <RNView key={index} testID={`carousel-item-${index}`}>
            {props.renderItem({ index, relativeProgress: { value: index } })}
          </RNView>
        ))}
      </RNView>
    );
  });
  Carousel.displayName = 'MockCarousel';

  return {
    __esModule: true,
    Carousel,
  };
});

describe('QRCarousel', () => {
  const mockOnSnap = jest.fn();

  const page0 = (
    <View testID="page-0">
      <Text>Lightning QR</Text>
    </View>
  );

  const page1 = (
    <View testID="page-1">
      <Text>OnChain QR</Text>
    </View>
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockWindow.width = 360;
    mockWindow.height = 800;
  });

  /** The page holding the code is square, so the window's shorter edge bounds it. Taking
   *  the width instead overflowed the viewport once the screen could rotate. */
  describe('sizing against the window', () => {
    const renderedHeight = async (): Promise<number | undefined> => {
      await render(<QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />);
      return mockCarouselProps.height;
    };

    it('keeps the portrait height in landscape rather than following the long edge', async () => {
      const portrait = await renderedHeight();

      mockWindow.width = 800;
      mockWindow.height = 360;

      expect(await renderedHeight()).toBe(portrait);
    });

    it('stays within the shorter edge in landscape', async () => {
      mockWindow.width = 800;
      mockWindow.height = 360;

      expect(await renderedHeight()).toBeLessThanOrEqual(360);
    });

    it('still spans the full width for paging', async () => {
      mockWindow.width = 800;
      mockWindow.height = 360;
      await render(<QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />);

      expect(mockCarouselProps.width).toBe(800);
    });
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(<QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />);

    expect(toJSON()).toBeTruthy();
  });

  it('renders both pages', async () => {
    const { getByText } = await render(
      <QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />,
    );

    expect(getByText('Lightning QR')).toBeTruthy();
    expect(getByText('OnChain QR')).toBeTruthy();
  });

  it('renders the carousel container', async () => {
    const { getByTestId } = await render(
      <QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />,
    );

    expect(getByTestId('carousel')).toBeTruthy();
  });

  it('renders two carousel items', async () => {
    const { getByTestId } = await render(
      <QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />,
    );

    expect(getByTestId('carousel-item-0')).toBeTruthy();
    expect(getByTestId('carousel-item-1')).toBeTruthy();
  });

  it('hands the snap callback to the carousel unchanged', async () => {
    await render(<QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />);

    mockCarouselProps.onSnapToItem?.(1);

    expect(mockOnSnap).toHaveBeenCalledWith(1);
  });

  /** A second drag without sideways movement cancels the snap in progress, which left the
   *  screen naming one payment type over the other one's code. */
  it('only lets a sideways drag start the gesture', async () => {
    await render(<QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />);
    const activeOffsetX = jest.fn();

    mockCarouselProps.onConfigurePanGesture?.({ activeOffsetX } as never);

    expect(activeOffsetX).toHaveBeenCalledWith([-10, 10]);
  });

  it('forwards its ref to the carousel', async () => {
    const ref = React.createRef<never>();
    await render(<QRCarousel ref={ref} page0={page0} page1={page1} onSnap={mockOnSnap} />);

    expect(mockCarouselProps.ref).toBe(ref);
  });

  it('sizes each page as a square of 250/360 of the shorter edge', async () => {
    const { getByTestId } = await render(
      <QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />,
    );

    const [page] = getByTestId('carousel-item-0').queryAll(
      (node) => typeof node.type === 'string' && Array.isArray(node.props.style),
    );
    expect(page.props.style).toEqual([{ alignSelf: 'center' }, { width: 250, height: 250 }]);
  });

  it('dims the off-centre page with an overlay faded by its distance from centre', async () => {
    const { getByTestId } = await render(
      <QRCarousel page0={page0} page1={page1} onSnap={mockOnSnap} />,
    );

    expect(mockInterpolate).toHaveBeenCalledWith(0, [-1, 0, 1], [0.5, 0, 0.5]);
    expect(mockInterpolate).toHaveBeenCalledWith(1, [-1, 0, 1], [0.5, 0, 0.5]);

    const overlayOf = (index: number) =>
      getByTestId(`carousel-item-${index}`).queryAll(
        (node) => typeof node.type === 'string' && node.props.pointerEvents === 'none',
      )[0];
    expect(overlayOf(0)).toHaveStyle({
      backgroundColor: '#bg',
      borderRadius: 20,
      opacity: 0,
    });
    expect(overlayOf(1)).toHaveStyle({ opacity: 0.5 });
  });
});
