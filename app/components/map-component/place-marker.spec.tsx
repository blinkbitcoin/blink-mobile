import { BTCMAP_FALLBACK_ICON, type BtcMapPlace } from '@app/btcmap';
import { PIN_ANCHOR } from '@app/components/map-component/marker-layout';
import {
  PIN_COLOR_BOOSTED,
  PIN_COLOR_DARK,
  PIN_GLYPH_LEFT,
  PIN_GLYPH_SIZE,
  PIN_GLYPH_TOP,
  PIN_HEIGHT,
  PIN_WIDTH,
} from '@app/components/map-component/pin-shape';
import { PlaceMarker } from '@app/components/map-component/place-marker';
import { dark, light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import { Path } from 'react-native-svg';
import MaterialIcon from 'react-native-vector-icons/MaterialIcons';
import type { ReactTestInstance } from 'react-test-renderer';

// The marker's props, as the map would receive them, and the redraw the hook
// schedules on the native marker behind its ref.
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

const renderMarker = (
  place: BtcMapPlace = PLACE,
  { mode = 'light', onPress = jest.fn() }: { mode?: 'light' | 'dark'; onPress?: jest.Mock } = {},
) =>
  render(
    <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
      <PlaceMarker place={place} onPress={onPress} />
    </ThemeProvider>,
  );

const fillOf = (view: ReturnType<typeof render>) =>
  // eslint-disable-next-line camelcase -- testing-library exposes this verbatim
  view.UNSAFE_getByType(Path).props.fill;

const glyphOf = (view: ReturnType<typeof render>) =>
  // eslint-disable-next-line camelcase -- testing-library exposes this verbatim
  view.UNSAFE_getByType(MaterialIcon).props;

beforeEach(() => {
  jest.clearAllMocks();
  mockMarkerProps = undefined;
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-06-01T12:00:00Z'));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('PlaceMarker', () => {
  it("sits its tip on the place's coordinate, keyed by the place's id", () => {
    renderMarker();

    expect(mockMarkerProps).toMatchObject({
      identifier: 'btcmap-place-7',
      testID: 'btcmap-place-7',
      coordinate: { latitude: 51.5072, longitude: -0.1276 },
      anchor: PIN_ANCHOR,
    });
  });

  it("draws the place's category glyph in white inside the pin's head", () => {
    const view = renderMarker();

    expect(glyphOf(view)).toMatchObject({
      name: 'local-cafe',
      size: PIN_GLYPH_SIZE,
      color: light._white,
    });
    expect(StyleSheet.flatten(glyphOf(view).style)).toEqual({
      position: 'absolute',
      left: PIN_GLYPH_LEFT,
      top: PIN_GLYPH_TOP,
    });
  });

  it('falls back to a neutral glyph for an icon it does not know', () => {
    const view = renderMarker({ ...PLACE, icon: 'not_an_icon_anywhere' });

    expect(glyphOf(view).name).toBe(BTCMAP_FALLBACK_ICON);
  });

  it("is exactly the pin's size, whatever the place is called", () => {
    const view = renderMarker();

    const pin = view.getByTestId('btcmap-place-7').children[0] as ReactTestInstance;
    expect(StyleSheet.flatten(pin.props.style)).toEqual({
      width: PIN_WIDTH,
      height: PIN_HEIGHT,
    });
  });

  it("fills with the theme's primary in light mode", () => {
    expect(fillOf(renderMarker())).toBe(light.primary);
  });

  it('fills with its own periwinkle in dark mode', () => {
    expect(fillOf(renderMarker(PLACE, { mode: 'dark' }))).toBe(PIN_COLOR_DARK);
  });

  it('turns orange while the place is boosted', () => {
    const view = renderMarker({ ...PLACE, boostedUntil: '2026-06-02T00:00:00Z' });

    expect(fillOf(view)).toBe(PIN_COLOR_BOOSTED);
  });

  it('goes back to the plain fill once the boost has lapsed', () => {
    const view = renderMarker({ ...PLACE, boostedUntil: '2026-05-31T00:00:00Z' });

    expect(fillOf(view)).toBe(light.primary);
  });

  it('hands the place to the map when tapped', () => {
    const onPress = jest.fn();
    const view = renderMarker(PLACE, { onPress });

    fireEvent.press(view.getByTestId('btcmap-place-7'));

    expect(onPress).toHaveBeenCalledWith(PLACE);
  });

  it('tracks view changes only until it has settled, then redraws once more', () => {
    renderMarker();
    expect(mockMarkerProps?.tracksViewChanges).toBe(true);

    act(() => {
      jest.advanceTimersByTime(400);
    });

    expect(mockMarkerProps?.tracksViewChanges).toBe(false);
    expect(mockRedraw).toHaveBeenCalledTimes(1);
  });

  it('starts tracking again when its colour changes', () => {
    const view = renderMarker();
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(mockMarkerProps?.tracksViewChanges).toBe(false);

    view.rerender(
      <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode: 'light' })}>
        <PlaceMarker
          place={{ ...PLACE, boostedUntil: '2026-06-02T00:00:00Z' }}
          onPress={jest.fn()}
        />
      </ThemeProvider>,
    );

    expect(mockMarkerProps?.tracksViewChanges).toBe(true);
  });

  it('is named for the React tree', () => {
    expect(PlaceMarker.displayName).toBe('PlaceMarker');
  });
});
