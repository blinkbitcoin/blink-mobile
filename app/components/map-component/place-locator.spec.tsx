import { PlaceLocator } from '@app/components/map-component/place-locator';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { render } from '@testing-library/react-native';
import type React from 'react';

import { ContextForScreen } from '../../../__tests__/screens/helper';

/** The real react-native-svg hosts receive processed props (a numeric fill), and the
 *  renderer only holds host elements, so Svg and Path are stood in by host elements
 *  that carry exactly the props the pin hands them. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const Svg = (props: Record<string, unknown>) =>
    ReactActual.createElement('Svg', { ...props, testID: 'svg' });
  const Path = (props: Record<string, unknown>) =>
    ReactActual.createElement('Path', { ...props, testID: 'svg-path' });
  return { __esModule: true, default: Svg, Path };
});

beforeEach(() => {
  loadLocale('en');
});

describe('PlaceLocator', () => {
  it('says how the pin works while it is being aimed', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <PlaceLocator />
      </ContextForScreen>,
    );

    expect(getByText('Move the map to put the pin on the place')).toBeTruthy();
  });

  it('takes no touches, so the map underneath keeps every one of them', async () => {
    // The pin is drawn over a map that is still being panned to aim it. A view
    // that swallowed touches would take them from the gesture it exists to
    // describe, and there is nothing on it to tap.
    const { getByTestId } = await render(
      <ContextForScreen>
        <PlaceLocator />
      </ContextForScreen>,
    );

    expect(getByTestId('place-pin').props.pointerEvents).toBe('none');
  });

  it('is blue in a white ring, so it is not read as a place already listed', async () => {
    // Every listed place is the accent; the pin being aimed is the one thing on
    // the map that is not a place yet. The ring is drawn under the fill.
    const screen = await render(
      <ContextForScreen>
        <PlaceLocator />
      </ContextForScreen>,
    );

    const [ring, fill] = screen.getAllByTestId('svg-path');
    expect(ring.props.stroke).toBe('#FFFFFF');
    expect(ring.props.strokeWidth).toBe(4);
    expect(fill.props.fill).toBe('#3050C4');
  });
});
