import { SuccessBadge } from '@app/components/success-badge/success-badge';
import { light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';

/** The real react-native-svg hosts receive processed props (a numeric stroke, the
 *  viewBox split up), so Svg and Path are stood in by host elements that carry exactly
 *  the props the badge hands them. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const Svg = (props: Record<string, unknown>) =>
    ReactActual.createElement('Svg', { ...props, testID: 'svg' });
  const Path = (props: Record<string, unknown>) =>
    ReactActual.createElement('Path', { ...props, testID: 'svg-path' });
  return { __esModule: true, default: Svg, Path };
});

const paths = () => screen.getAllByTestId('svg-path');

const theme = createTheme({ lightColors: light, mode: 'light' });

const renderBadge = (props: React.ComponentProps<typeof SuccessBadge> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <SuccessBadge {...props} />
    </ThemeProvider>,
  );

describe('SuccessBadge', () => {
  /** The drawing runs for about a second on Reanimated's timers, and each frame writes the
   *  animated props onto the Path stand-ins, which can't take them. On real timers that
   *  frame outlived the test, and under a loaded full run it could land after the file's
   *  environment was torn down and fail the suite. Fake timers, with the badge unmounted
   *  and its pending frames dropped before each test ends, leave nothing running. These
   *  tests read the drawing's resting props, not its motion. */
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    await screen.unmount();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('draws the seal and the check in the success green by default', async () => {
    await renderBadge();

    const strokes = paths().map((path) => path.props.stroke);

    expect(strokes).toEqual([light._green, light._green]);
  });

  it('draws in the colour it is given', async () => {
    await renderBadge({ color: '#123456' });

    const strokes = paths().map((path) => path.props.stroke);

    expect(strokes).toEqual(['#123456', '#123456']);
  });

  it('scales the drawing to the size it is given, keeping its own view box', async () => {
    await renderBadge({ size: 72 });

    const svg = screen.getByTestId('svg');

    expect(svg.props.width).toBe(72);
    expect(svg.props.height).toBe(72);
    expect(svg.props.viewBox).toBe('0 0 49 49');
  });

  it('parks each dash a full stroke clear of its path, so no round cap shows at rest', async () => {
    await renderBadge();

    for (const path of paths()) {
      const [dash, gap] = path.props.strokeDasharray;

      expect(gap - dash).toBeCloseTo(2 * path.props.strokeWidth);
    }
  });

  /** Sent shown at its end, after the lock screen cut its play off, has nothing to draw. */
  it('mounts fully drawn when asked to, and stays so', async () => {
    await renderBadge({ isDrawn: true, delay: 150 });

    const offsets = () => paths().map((path) => path.props.strokeDashoffset);
    expect(offsets()).toEqual([0, 0]);

    await act(() => jest.advanceTimersByTime(2000));
    expect(offsets()).toEqual([0, 0]);
  });
});
