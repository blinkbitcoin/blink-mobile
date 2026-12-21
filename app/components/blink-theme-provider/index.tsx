import { useEffectiveTheme } from '@app/hooks/use-effective-theme';
import theme from '@app/rne-theme/theme';
import { type ThemeMode, ThemeProvider } from '@rn-vui/themed';
import type * as React from 'react';
import { Appearance } from 'react-native';

export const BlinkThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme: themePreference } = useEffectiveTheme();

  let mode: ThemeMode = 'light';
  if (themePreference === 'system') {
    const systemScheme = Appearance.getColorScheme();
    if (systemScheme === 'light' || systemScheme === 'dark') {
      mode = systemScheme;
    }
  } else {
    mode = themePreference;
  }

  return (
    <ThemeProvider
      theme={{
        ...theme,
        mode,
      }}
    >
      {children}
    </ThemeProvider>
  );
};
