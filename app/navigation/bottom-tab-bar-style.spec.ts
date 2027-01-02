import { BAR_HEIGHT, useBottomTabBarStyle } from '@app/navigation/bottom-tab-bar-style';
import { dark, light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { renderHook } from '@testing-library/react-native';
import { createElement, type ReactNode } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';

let mockBottomInset = 0;
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: mockBottomInset, left: 0, right: 0 }),
}));

/** Built once per mode: a new theme on every render would rebuild the style too. */
const themes = {
  light: createTheme({ lightColors: light, darkColors: dark, mode: 'light' }),
  dark: createTheme({ lightColors: light, darkColors: dark, mode: 'dark' }),
};

const renderStyle = async (mode: 'light' | 'dark' = 'dark', options?: { overContent?: boolean }) =>
  renderHook(() => useBottomTabBarStyle(options), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(ThemeProvider, { theme: themes[mode] }, children),
  });

const renderBarStyle = async (
  mode: 'light' | 'dark' = 'dark',
  options?: { overContent?: boolean },
) => StyleSheet.flatten((await renderStyle(mode, options)).result.current) as ViewStyle;

describe('useBottomTabBarStyle', () => {
  beforeEach(() => {
    mockBottomInset = 0;
  });

  it.each([0, 24, 34])(
    'is 73 tall plus the %ddp bottom inset, which goes below the content',
    async (inset) => {
      mockBottomInset = inset;

      const style = await renderBarStyle();

      expect(BAR_HEIGHT).toBe(73);
      expect(style.height).toBe(73 + inset);
      expect(style.paddingBottom).toBe(inset);
    },
  );

  // 1 border + 5.5 bar padding + the tab button's own 5 = 11.5 above the 50dp content,
  // and 73 - 11.5 - 50 = 11.5 below it.
  it('centres the 50dp tab content in the bar, with the border inside the padding', async () => {
    const style = await renderBarStyle();

    expect(style.borderTopWidth).toBe(1);
    expect(Number(style.borderTopWidth) + Number(style.paddingTop) + 5).toBe(11.5);
    expect(style.paddingHorizontal).toBe(10);
  });

  it.each([
    ['dark', dark],
    ['light', light],
  ] as const)('has a neutral top border and 12px top corners in %s mode', async (mode, colors) => {
    const style = await renderBarStyle(mode);

    expect(style.borderColor).toBe(colors.neutral);
    expect(style.backgroundColor).toBe(colors.backgroundDefault);
    expect(style.borderTopLeftRadius).toBe(12);
    expect(style.borderTopRightRadius).toBe(12);
    expect(style.borderBottomLeftRadius).toBeUndefined();
    expect(style.borderBottomRightRadius).toBeUndefined();
  });

  // Without side borders, Android thins the top border to nothing around the corners.
  it('draws the border round the corners, with the side borders just off screen', async () => {
    const style = await renderBarStyle();

    expect(style.borderLeftWidth).toBe(1);
    expect(style.borderRightWidth).toBe(1);
    expect(style.borderBottomWidth).toBeUndefined();
    expect(style.marginHorizontal).toBe(-1);
    expect(Number(style.marginHorizontal) + Number(style.borderLeftWidth)).toBe(0);
  });

  it("draws no shadow, overriding the navigator's Android elevation", async () => {
    expect((await renderBarStyle()).elevation).toBe(0);
  });

  it('stays in the layout below the screen by default', async () => {
    expect((await renderBarStyle()).position).toBeUndefined();
  });

  it('lies over the screen with overContent, keeping the rest of its style', async () => {
    const below = await renderBarStyle();

    expect(await renderBarStyle('dark', { overContent: true })).toEqual({
      ...below,
      position: 'absolute',
    });
  });

  /** The map screen restores the bar from an effect keyed on this style. */
  it('hands back the same style across renders', async () => {
    const { result, rerender } = await renderStyle();
    const first = result.current;

    await rerender({});

    expect(result.current).toBe(first);
  });
});
