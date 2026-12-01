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
import Svg, { Path } from 'react-native-svg';

const themeFor = (mode: 'light' | 'dark') =>
  createTheme({ lightColors: light, darkColors: dark, mode });

const PinColor: React.FC<{ isBoosted: boolean }> = ({ isBoosted }) => (
  <Text testID="pin-color">{usePinColor(isBoosted)}</Text>
);

const GlyphColor: React.FC = () => <Text testID="glyph-color">{usePinGlyphColor()}</Text>;

const readIn = (mode: 'light' | 'dark', element: React.ReactElement, testID: string) => {
  const { getByTestId } = render(<ThemeProvider theme={themeFor(mode)}>{element}</ThemeProvider>);
  return getByTestId(testID).props.children;
};

describe('usePinColor', () => {
  it("is the theme's primary in light mode", () => {
    expect(readIn('light', <PinColor isBoosted={false} />, 'pin-color')).toBe(light.primary);
  });

  it('is its own periwinkle in dark mode, where primary turns amber', () => {
    expect(readIn('dark', <PinColor isBoosted={false} />, 'pin-color')).toBe(PIN_COLOR_DARK);
    expect(PIN_COLOR_DARK).toBe('#8D9EDD');
  });

  it('is bitcoin orange for a boosted place in either mode', () => {
    expect(readIn('light', <PinColor isBoosted />, 'pin-color')).toBe(PIN_COLOR_BOOSTED);
    expect(readIn('dark', <PinColor isBoosted />, 'pin-color')).toBe(PIN_COLOR_BOOSTED);
    expect(PIN_COLOR_BOOSTED).toBe('#F7931A');
  });
});

describe('usePinGlyphColor', () => {
  it("is pinned white in both modes rather than following the theme's white", () => {
    expect(readIn('light', <GlyphColor />, 'glyph-color')).toBe(light._white);
    expect(readIn('dark', <GlyphColor />, 'glyph-color')).toBe(dark._white);
    expect(dark._white).toBe('#FFFFFF');
  });
});

describe('PinShape', () => {
  it("draws the teardrop at the pin's size in the colour it is given", () => {
    const view = render(<PinShape color="#123456" />);

    const svg = view.UNSAFE_getByType(Svg);
    expect(svg.props).toMatchObject({
      width: PIN_WIDTH,
      height: PIN_HEIGHT,
      viewBox: '0 0 32 43',
    });
    expect(PIN_WIDTH).toBe(32);
    expect(PIN_HEIGHT).toBe(43);

    const path = view.UNSAFE_getByType(Path);
    expect(path.props.fill).toBe('#123456');
    expect(path.props.d).toMatch(/^M0 16\.0333C.*Z$/);
  });
});
