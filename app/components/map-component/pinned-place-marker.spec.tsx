import {
  OUTLINED_PIN_ANCHOR,
  OUTLINED_PIN_HEIGHT,
  OUTLINED_PIN_WIDTH,
} from '@app/components/map-component/pin-shape';
import { PinnedPlaceMarker } from '@app/components/map-component/pinned-place-marker';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

// The marker's props, as the map would receive them.
let mockMarkerProps: Record<string, unknown> | undefined;
jest.mock('react-native-maps', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const Marker = ReactActual.forwardRef(
    (props: Record<string, unknown> & { children?: React.ReactNode }, ref: React.Ref<unknown>) => {
      mockMarkerProps = props;
      ReactActual.useImperativeHandle(ref, () => ({ redraw: jest.fn() }));
      return ReactActual.createElement(RN.View, { testID: props.testID as string }, props.children);
    },
  );
  return { __esModule: true, Marker };
});

/** The real react-native-svg hosts receive processed props (a numeric fill), so Svg and
 *  Path are stood in by host elements that carry exactly the props the pin hands them. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const Svg = (props: Record<string, unknown>) =>
    ReactActual.createElement('Svg', { ...props, testID: 'svg' });
  const Path = (props: Record<string, unknown>) =>
    ReactActual.createElement('Path', { ...props, testID: 'svg-path' });
  return { __esModule: true, default: Svg, Path };
});

const COORDINATE = { latitude: 51.5072, longitude: -0.1276 };

const renderMarker = async () =>
  render(
    <ThemeProvider theme={theme}>
      <PinnedPlaceMarker coordinate={COORDINATE} />
    </ThemeProvider>,
  );

beforeEach(() => {
  mockMarkerProps = undefined;
});

describe('PinnedPlaceMarker', () => {
  it('stays on the coordinate Continue fixed, its point on the place', async () => {
    await renderMarker();

    expect(mockMarkerProps).toMatchObject({
      identifier: 'pinned-place',
      testID: 'pinned-place-pin',
      coordinate: COORDINATE,
      anchor: OUTLINED_PIN_ANCHOR,
    });
  });

  it('takes no taps, so it carries no instruction to move it', async () => {
    await renderMarker();

    expect(mockMarkerProps?.tappable).toBe(false);
  });

  it("is the locator's blue teardrop in a white ring, in the outlined pin's box", async () => {
    const { getAllByTestId, getByTestId } = await renderMarker();

    const [ring, fill] = getAllByTestId('svg-path');
    expect(ring.props.stroke).toBe(light.staticWhite);
    expect(fill.props.fill).toBe(light._blue);
    const [box] = getByTestId('pinned-place-pin').children;
    if (!box || typeof box === 'string') throw new Error('the pin is not drawn in a box');
    expect(StyleSheet.flatten(box.props.style)).toEqual({
      width: OUTLINED_PIN_WIDTH,
      height: OUTLINED_PIN_HEIGHT,
    });
  });
});
