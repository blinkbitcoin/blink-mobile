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
import type { TestInstance as ReactTestInstance } from 'test-renderer';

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

/** The real react-native-svg Path receives a processed numeric fill, so it is stood in by a
 *  host element that carries exactly the props PinShape hands it. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const actual = jest.requireActual('react-native-svg');
  const Path = (props: Record<string, unknown>) =>
    ReactActual.createElement('Path', { ...props, testID: 'svg-path' });
  return { ...actual, __esModule: true, Path };
});

/** The real icon renders a font glyph, so it is stood in by a host element that carries
 *  exactly the props the marker hands it. */
jest.mock('react-native-vector-icons/MaterialIcons', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const MaterialIcon = (props: Record<string, unknown>) =>
    ReactActual.createElement('MaterialIcon', { ...props, testID: 'material-icon' });
  return { __esModule: true, default: MaterialIcon };
});

const PLACE: BtcMapPlace = {
  id: 7,
  latitude: 51.5072,
  longitude: -0.1276,
  icon: 'local_cafe',
};

const renderMarker = async (
  place: BtcMapPlace = PLACE,
  { mode = 'light', onPress = jest.fn() }: { mode?: 'light' | 'dark'; onPress?: jest.Mock } = {},
) =>
  render(
    <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
      <PlaceMarker place={place} onPress={onPress} />
    </ThemeProvider>,
  );

const fillOf = (view: Awaited<ReturnType<typeof render>>) =>
  view.getByTestId('svg-path').props.fill;

const glyphOf = (view: Awaited<ReturnType<typeof render>>) =>
  view.getByTestId('material-icon').props;

beforeEach(() => {
  jest.clearAllMocks();
  mockMarkerProps = undefined;
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-06-01T12:00:00Z'));
});

afterEach(() => {
  jest.useRealTimers();
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { Accessibility: { mapPlace: () => 'Place that accepts bitcoin' } },
  }),
}));

describe('PlaceMarker', () => {
  it("sits its tip on the place's coordinate, keyed by the place's id", async () => {
    await renderMarker();

    expect(mockMarkerProps).toMatchObject({
      identifier: 'btcmap-place-7',
      testID: 'btcmap-place-7',
      coordinate: { latitude: 51.5072, longitude: -0.1276 },
      anchor: PIN_ANCHOR,
    });
  });

  it("draws the place's category glyph in white inside the pin's head", async () => {
    const view = await renderMarker();

    expect(glyphOf(view)).toMatchObject({
      name: 'local-cafe',
      size: PIN_GLYPH_SIZE,
      color: light.staticWhite,
    });
    expect(StyleSheet.flatten(glyphOf(view).style)).toEqual({
      position: 'absolute',
      left: PIN_GLYPH_LEFT,
      top: PIN_GLYPH_TOP,
    });
  });

  it('falls back to a neutral glyph for an icon it does not know', async () => {
    const view = await renderMarker({ ...PLACE, icon: 'not_an_icon_anywhere' });

    expect(glyphOf(view).name).toBe(BTCMAP_FALLBACK_ICON);
  });

  it("is exactly the pin's size, whatever the place is called", async () => {
    const view = await renderMarker();

    const pin = view.getByTestId('btcmap-place-7').children[0] as ReactTestInstance;
    expect(StyleSheet.flatten(pin.props.style)).toEqual({
      width: PIN_WIDTH,
      height: PIN_HEIGHT,
    });
  });

  it("fills with the theme's primary in light mode", async () => {
    expect(fillOf(await renderMarker())).toBe(light.accent);
  });

  it('fills with its own periwinkle in dark mode', async () => {
    expect(fillOf(await renderMarker(PLACE, { mode: 'dark' }))).toBe(PIN_COLOR_DARK);
  });

  it('turns orange while the place is boosted', async () => {
    const view = await renderMarker({ ...PLACE, boostedUntil: '2026-06-02T00:00:00Z' });

    expect(fillOf(view)).toBe(PIN_COLOR_BOOSTED);
  });

  it('goes back to the plain fill once the boost has lapsed', async () => {
    const view = await renderMarker({ ...PLACE, boostedUntil: '2026-05-31T00:00:00Z' });

    expect(fillOf(view)).toBe(light.accent);
  });

  it('hands the place to the map when tapped', async () => {
    const onPress = jest.fn();
    const view = await renderMarker(PLACE, { onPress });

    await fireEvent.press(view.getByTestId('btcmap-place-7'));

    expect(onPress).toHaveBeenCalledWith(PLACE);
  });

  it('tracks view changes only until it has settled, then redraws once more', async () => {
    await renderMarker();
    expect(mockMarkerProps?.tracksViewChanges).toBe(true);

    await act(() => {
      jest.advanceTimersByTime(400);
    });

    expect(mockMarkerProps?.tracksViewChanges).toBe(false);
    expect(mockRedraw).toHaveBeenCalledTimes(1);
  });

  it('starts tracking again when its colour changes', async () => {
    const view = await renderMarker();
    await act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(mockMarkerProps?.tracksViewChanges).toBe(false);

    await view.rerender(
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
