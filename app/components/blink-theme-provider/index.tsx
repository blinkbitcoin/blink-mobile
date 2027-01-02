import { useEffectiveTheme } from '@app/hooks/use-effective-theme';
import theme from '@app/rne-theme/theme';
import { type ThemeMode, ThemeProvider } from '@rn-vui/themed';
import type * as React from 'react';
import { Appearance, StatusBar } from 'react-native';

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
      {/* The base status bar entry, under every screen's own: a screen that renders no
          Screen, or the gap while one screen hands focus to the next, still gets icons
          that contrast with the theme. */}
      <StatusBar barStyle={mode === 'light' ? 'dark-content' : 'light-content'} />
      {children}
    </ThemeProvider>
  );
};
