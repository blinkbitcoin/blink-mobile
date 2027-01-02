import { dark, light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { useSharedStepStyles } from '@app/screens/card-screen/order-card-screens/steps/shared-styles';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

const LightThemeWrapper = ({ children }: PropsWithChildren) => (
  <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode: 'light' })}>
    {children}
  </ThemeProvider>
);

const DarkThemeWrapper = ({ children }: PropsWithChildren) => (
  <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode: 'dark' })}>
    {children}
  </ThemeProvider>
);

const wrapperFor = (mode: 'light' | 'dark') =>
  mode === 'light' ? LightThemeWrapper : DarkThemeWrapper;

describe('useSharedStepStyles', () => {
  it('returns the shared step layout styles', async () => {
    const { result } = await renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor('light'),
    });

    expect(result.current.section).toEqual({ gap: groupTitleGap });
    expect(result.current.settingsGroupContainer).toEqual({
      marginTop: 0,
      borderRadius: 12,
    });
    expect(result.current.dividerStyle).toEqual({ marginHorizontal: 22 });
  });

  it('uses the light theme secondary text for section titles in light mode', async () => {
    const { result } = await renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor('light'),
    });

    expect(result.current.sectionTitle).toEqual({
      color: light.textSecondary,
      fontSize: 14,
      fontFamily: fonts.regular,
      lineHeight: 20,
    });
    expect(result.current.sectionTitle.color).toBe('#393939');
  });

  it('uses the dark theme secondary text for section titles in dark mode', async () => {
    const { result } = await renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor('dark'),
    });

    expect(result.current.sectionTitle.color).toBe(dark.textSecondary);
    expect(result.current.sectionTitle.color).toBe('#E9E8E8');
  });
});
