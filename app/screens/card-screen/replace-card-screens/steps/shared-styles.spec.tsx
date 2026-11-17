import { dark, light } from '@app/rne-theme/colors';
import { useSharedStepStyles } from '@app/screens/card-screen/replace-card-screens/steps/shared-styles';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

const renderStyles = async (mode: 'light' | 'dark') =>
  renderHook(() => useSharedStepStyles(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
        {children}
      </ThemeProvider>
    ),
  });

describe('useSharedStepStyles', () => {
  it('returns the section, title, group and divider styles', async () => {
    const { result } = await renderStyles('light');

    expect(result.current.section).toEqual({ gap: 3 });
    expect(result.current.sectionTitle).toEqual({
      color: light.textOnBackground,
      fontSize: 14,
      fontFamily: 'Source Sans Pro',
      fontWeight: '400',
      lineHeight: 20,
    });
    expect(result.current.settingsGroupContainer).toEqual({
      marginTop: 0,
      borderRadius: 12,
    });
    expect(result.current.dividerStyle).toEqual({ marginHorizontal: 22 });
  });

  it("colours the section title with the dark theme's black", async () => {
    const { result } = await renderStyles('dark');

    expect(result.current.sectionTitle.color).toBe(dark.textOnBackground);
    expect(dark.textOnBackground).not.toBe(light.textOnBackground);
  });
});
