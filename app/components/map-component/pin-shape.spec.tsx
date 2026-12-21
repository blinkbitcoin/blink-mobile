import {
  PIN_COLOR_BOOSTED,
  PIN_COLOR_DARK,
  PIN_HEIGHT,
  PIN_WIDTH,
  PinShape,
  usePinColor,
  usePinGlyphColor,
} from '@app/components/map-component/pin-shape';
import { dark, light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

/** The real react-native-svg hosts receive processed props (a numeric fill, the
 *  viewBox split into vbWidth/minX...), so Svg and Path are stood in by host
 *  elements that carry exactly the props PinShape hands them. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const Svg = (props: Record<string, unknown>) =>
    ReactActual.createElement('Svg', { ...props, testID: 'svg' });
  const Path = (props: Record<string, unknown>) =>
    ReactActual.createElement('Path', { ...props, testID: 'svg-path' });
  return { __esModule: true, default: Svg, Path };
});

const themeFor = (mode: 'light' | 'dark') =>
  createTheme({ lightColors: light, darkColors: dark, mode });

const PinColor: React.FC<{ isBoosted: boolean }> = ({ isBoosted }) => (
  <Text testID="pin-color">{usePinColor(isBoosted)}</Text>
);

const GlyphColor: React.FC = () => <Text testID="glyph-color">{usePinGlyphColor()}</Text>;

const readIn = async (mode: 'light' | 'dark', element: React.ReactElement, testID: string) => {
  const { getByTestId } = await render(
    <ThemeProvider theme={themeFor(mode)}>{element}</ThemeProvider>,
  );
  return getByTestId(testID).props.children;
};

describe('usePinColor', () => {
  it("is the theme's primary in light mode", async () => {
    expect(await readIn('light', <PinColor isBoosted={false} />, 'pin-color')).toBe(light.accent);
  });

  it('is its own periwinkle in dark mode, where primary turns amber', async () => {
    expect(await readIn('dark', <PinColor isBoosted={false} />, 'pin-color')).toBe(PIN_COLOR_DARK);
    expect(PIN_COLOR_DARK).toBe('#8D9EDD');
  });

  it('is bitcoin orange for a boosted place in either mode', async () => {
    expect(await readIn('light', <PinColor isBoosted />, 'pin-color')).toBe(PIN_COLOR_BOOSTED);
    expect(await readIn('dark', <PinColor isBoosted />, 'pin-color')).toBe(PIN_COLOR_BOOSTED);
    expect(PIN_COLOR_BOOSTED).toBe('#F7931A');
  });
});

describe('usePinGlyphColor', () => {
  it("is pinned white in both modes rather than following the theme's white", async () => {
    expect(await readIn('light', <GlyphColor />, 'glyph-color')).toBe(light.staticWhite);
    expect(await readIn('dark', <GlyphColor />, 'glyph-color')).toBe(dark.staticWhite);
    expect(dark.staticWhite).toBe('#FFFFFF');
  });
});

describe('PinShape', () => {
  it("draws the teardrop at the pin's size in the colour it is given", async () => {
    const view = await render(<PinShape color="#123456" />);

    const svg = view.getByTestId('svg');
    expect(svg.props).toMatchObject({
      width: PIN_WIDTH,
      height: PIN_HEIGHT,
      viewBox: '0 0 32 43',
    });
    expect(PIN_WIDTH).toBe(32);
    expect(PIN_HEIGHT).toBe(43);

    const path = view.getByTestId('svg-path');
    expect(path.props.fill).toBe('#123456');
    expect(path.props.d).toMatch(/^M0 16\.0333C.*Z$/);
  });
});
