import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider, useTheme } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { useEffect } from 'react';

jest.mock('@app/utils/ip-country-lookup');

import { RestrictedRegionBanner } from '@app/components/restricted-region';

loadLocale('en');
const LL = i18nObject('en');

/** Reads the palette from inside the same provider the banner renders under, so the
 *  colour assertions follow the theme instead of hardcoding hexes. */
const probedTheme: { colors?: { accent: string; surfaceStatic: string } } = {};
const ThemeProbe: React.FC = () => {
  const { colors } = useTheme().theme;
  useEffect(() => {
    probedTheme.colors = colors;
  }, [colors]);
  return null;
};

const palette = () => {
  if (!probedTheme.colors) throw new Error('theme probe did not render');
  return probedTheme.colors;
};

const renderBanner = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <ThemeProbe />
        <RestrictedRegionBanner />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('RestrictedRegionBanner', () => {
  it('shows the fixed copy', async () => {
    const { getByText, getByTestId } = await renderBanner();

    expect(getByTestId('restricted-region-banner')).toBeTruthy();
    expect(getByText(LL.RestrictedRegion.title())).toBeTruthy();
    expect(
      getByText(`${LL.RestrictedRegion.body()}\n\n${LL.RestrictedRegion.bodyReturn()}`),
    ).toBeTruthy();
  });

  /** Shares the backup nudge's accent border, but nothing on it is tappable, so it
   *  takes the surfaceStatic fill where the nudge, a SettingsCard, keeps surfaceInteractive. */
  it('wears the accent border on the surfaceStatic fill', async () => {
    const { getByTestId, getByText } = await renderBanner();
    const { accent, surfaceStatic } = palette();

    expect(getByTestId('restricted-region-banner')).toHaveStyle({
      borderColor: accent,
      backgroundColor: surfaceStatic,
    });
    expect(getByText(LL.RestrictedRegion.title())).toHaveStyle({ color: accent });
  });
});
