import type { BtcMapPlace } from '@app/btcmap';
import {
  LABEL_ANCHOR,
  LABEL_BASELINE_DROP,
  LABEL_FONT_SIZE,
  LABEL_HALO_PADDING,
  LABEL_LINE_HEIGHT,
  LABEL_MAX_WIDTH,
  LABEL_OFFSET_X,
} from '@app/components/map-component/marker-layout';
import {
  LABEL_HALO_COLOR_LIGHT,
  PlaceLabelMarker,
} from '@app/components/map-component/place-label-marker';
import { dark, light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';

let mockMarkerProps: Record<string, unknown> | undefined;
const mockRedraw = jest.fn();
jest.mock('react-native-maps', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const Marker = ReactActual.forwardRef(
    (props: Record<string, unknown> & { children?: React.ReactNode }, ref: React.Ref<unknown>) => {
      mockMarkerProps = props;
      ReactActual.useImperativeHandle(ref, () => ({ redraw: mockRedraw }));
      return ReactActual.createElement(
        RN.Pressable,
        { testID: props.testID as string, onPress: props.onPress as () => void },
        props.children,
      );
    },
  );
  return { __esModule: true, Marker };
});

const PLACE: BtcMapPlace = {
  id: 7,
  latitude: 51.5072,
  longitude: -0.1276,
  icon: 'local_cafe',
};

const themed = (node: React.ReactElement, mode: 'light' | 'dark' = 'light') => (
  <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
    {node}
  </ThemeProvider>
);

const renderLabel = ({
  name = 'Satoshi Coffee',
  mode = 'light',
  onPress = jest.fn(),
}: {
  name?: string;
  mode?: 'light' | 'dark';
  onPress?: jest.Mock;
} = {}) => render(themed(<PlaceLabelMarker place={PLACE} name={name} onPress={onPress} />, mode));

const labelStyle = (view: ReturnType<typeof render>) =>
  StyleSheet.flatten(view.getByText('Satoshi Coffee').props.style);

beforeEach(() => {
  jest.clearAllMocks();
  mockMarkerProps = undefined;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('PlaceLabelMarker', () => {
  it("stands its own marker on the place's coordinate, keyed by the place's id", () => {
    renderLabel();

    expect(mockMarkerProps).toMatchObject({
      identifier: 'btcmap-label-7',
      testID: 'btcmap-label-7',
      coordinate: { latitude: 51.5072, longitude: -0.1276 },
      anchor: LABEL_ANCHOR,
    });
  });

  it('draws the name on one line, cut with an ellipsis and never font-scaled', () => {
    const view = renderLabel();
    const text = view.getByText('Satoshi Coffee');

    expect(text.props).toMatchObject({
      numberOfLines: 1,
      ellipsizeMode: 'tail',
      allowFontScaling: false,
    });
  });

  it('puts the name beside the pin with padding, leaving the anchor corner where it is', () => {
    const view = renderLabel();

    const row = view.getByTestId('btcmap-label-7').children[0] as ReactTestInstance;
    expect(StyleSheet.flatten(row.props.style)).toEqual({
      paddingLeft: LABEL_OFFSET_X,
      paddingBottom: LABEL_BASELINE_DROP,
      paddingTop: LABEL_HALO_PADDING,
      paddingRight: LABEL_HALO_PADDING,
    });
  });

  it('holds the text to the size the collision pass measured', () => {
    expect(labelStyle(renderLabel())).toMatchObject({
      height: LABEL_LINE_HEIGHT,
      maxWidth: LABEL_MAX_WIDTH,
      fontSize: LABEL_FONT_SIZE,
      lineHeight: LABEL_LINE_HEIGHT,
      fontWeight: '600',
      textAlign: 'left',
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 3,
    });
  });

  it('draws dark text on a darkened halo in light mode', () => {
    expect(labelStyle(renderLabel())).toMatchObject({
      color: light.black,
      textShadowColor: LABEL_HALO_COLOR_LIGHT,
    });
    expect(LABEL_HALO_COLOR_LIGHT).toBe('#666666');
  });

  it('draws light text on a black halo in dark mode', () => {
    expect(labelStyle(renderLabel({ mode: 'dark' }))).toMatchObject({
      color: dark.black,
      textShadowColor: dark.white,
    });
  });

  it('opens the place when the name is tapped', () => {
    const onPress = jest.fn();
    const view = renderLabel({ onPress });

    fireEvent.press(view.getByTestId('btcmap-label-7'));

    expect(onPress).toHaveBeenCalledWith(PLACE);
  });

  it('settles once the name has painted, and tracks again for a new name', () => {
    const view = renderLabel();
    expect(mockMarkerProps?.tracksViewChanges).toBe(true);

    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(mockMarkerProps?.tracksViewChanges).toBe(false);
    expect(mockRedraw).toHaveBeenCalledTimes(1);

    view.rerender(themed(<PlaceLabelMarker place={PLACE} name="Pick n Pay" onPress={jest.fn()} />));

    expect(view.getByText('Pick n Pay')).toBeTruthy();
    expect(mockMarkerProps?.tracksViewChanges).toBe(true);
  });

  it('is named for the React tree', () => {
    expect(PlaceLabelMarker.displayName).toBe('PlaceLabelMarker');
  });
});
