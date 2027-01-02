import {
  ClusterMarker,
  type ClusterMarkerData,
} from '@app/components/map-component/cluster-marker';
import { light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const mockRedraw = jest.fn();
let capturedMarkerProps: Record<string, unknown> | undefined;

jest.mock('react-native-maps', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const Marker = ReactActual.forwardRef(
    (props: Record<string, unknown> & { children?: React.ReactNode }, ref) => {
      ReactActual.useImperativeHandle(ref, () => ({ redraw: mockRedraw }));
      capturedMarkerProps = props;
      return ReactActual.createElement(
        RN.Pressable,
        { testID: props.testID as string, onPress: props.onPress as () => void },
        props.children,
      );
    },
  );
  return { __esModule: true, default: RN.View, Marker };
});

jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const actual = jest.requireActual<typeof import('react-native-svg')>('react-native-svg');
  const Circle = (props: Record<string, unknown>) =>
    ReactActual.createElement(RN.View, { ...props, testID: 'svg-circle' });
  return { ...actual, __esModule: true, default: actual.default, Circle };
});

const CLUSTER: ClusterMarkerData = {
  id: 'c-42',
  latitude: 13.4956,
  longitude: -88.5333,
  count: 128,
};

const renderCluster = async (onPress = jest.fn(), cluster = CLUSTER) =>
  render(
    <ThemeProvider theme={theme}>
      <ClusterMarker cluster={cluster} onPress={onPress} />
    </ThemeProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  capturedMarkerProps = undefined;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ClusterMarker', () => {
  it('prints how many places the cluster stands for', async () => {
    const { getByText } = await renderCluster();

    expect(getByText('128')).toBeTruthy();
  });

  it("centres a marker named after the cluster on the cluster's coordinate", async () => {
    const { getByTestId } = await renderCluster();

    expect(getByTestId('btcmap-cluster-c-42')).toBeTruthy();
    expect(capturedMarkerProps?.identifier).toBe('btcmap-cluster-c-42');
    expect(capturedMarkerProps?.coordinate).toEqual({
      latitude: 13.4956,
      longitude: -88.5333,
    });
    expect(capturedMarkerProps?.anchor).toEqual({ x: 0.5, y: 0.5 });
  });

  it('hands the pressed cluster back to whoever is listening', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderCluster(onPress);

    await fireEvent.press(getByTestId('btcmap-cluster-c-42'));

    expect(onPress).toHaveBeenCalledWith(CLUSTER);
  });

  it("draws two concentric discs in the theme's green, the inner one more opaque", async () => {
    const view = await renderCluster();

    const discs = view.getAllByTestId('svg-circle').map(({ props }) => ({
      r: props.r,
      cx: props.cx,
      cy: props.cy,
      fill: props.fill,
      fillOpacity: props.fillOpacity,
    }));

    expect(discs).toEqual([
      { r: 22.5, cx: 22.5, cy: 22.5, fill: light.staticSuccess, fillOpacity: 0.3 },
      { r: 16.5, cx: 22.5, cy: 22.5, fill: light.staticSuccess, fillOpacity: 0.7 },
    ]);
  });

  it('pins the count white, whatever the theme', async () => {
    const { getByText } = await renderCluster();

    const style = StyleSheet.flatten(getByText('128').props.style);
    expect(style).toMatchObject({ color: light.staticWhite, fontSize: 14, fontFamily: fonts.bold });
  });

  it('stops tracking its view once it has had time to paint, and redraws itself', async () => {
    jest.useFakeTimers();
    await renderCluster();

    expect(capturedMarkerProps?.tracksViewChanges).toBe(true);

    await act(() => {
      jest.advanceTimersByTime(400);
    });

    expect(capturedMarkerProps?.tracksViewChanges).toBe(false);
    expect(mockRedraw).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(800);
    });

    expect(mockRedraw).toHaveBeenCalledTimes(2);
  });

  it('tracks its view again when the count changes', async () => {
    jest.useFakeTimers();
    const { rerender } = await renderCluster();
    await act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(capturedMarkerProps?.tracksViewChanges).toBe(false);

    await rerender(
      <ThemeProvider theme={theme}>
        <ClusterMarker cluster={{ ...CLUSTER, count: 129 }} onPress={jest.fn()} />
      </ThemeProvider>,
    );

    expect(capturedMarkerProps?.tracksViewChanges).toBe(true);
  });

  it('is named for the React tree', () => {
    expect(ClusterMarker.displayName).toBe('ClusterMarker');
  });
});
