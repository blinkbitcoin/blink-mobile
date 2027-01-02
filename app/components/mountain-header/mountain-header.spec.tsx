import { MountainHeader } from '@app/components/mountain-header/mountain-header';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

loadLocale('en');

const renderHeader = async (ui: React.ReactElement) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{ui}</TypesafeI18n>
    </ThemeProvider>,
  );

describe('MountainHeader', () => {
  it('shows the earned amount in sats when it is available', async () => {
    const { getByText } = await renderHeader(
      <MountainHeader amount="1,000" color="#123456" isAvailable={true} />,
    );

    expect(getByText('You Earned')).toBeTruthy();
    expect(getByText('1,000 sats')).toBeTruthy();
  });

  it('hides the earned amount when it is not available', async () => {
    const { queryByText } = await renderHeader(
      <MountainHeader amount="1,000" color="#123456" isAvailable={false} />,
    );

    expect(queryByText('You Earned')).toBeNull();
    expect(queryByText('1,000 sats')).toBeNull();
  });

  it('paints the outer container with the given colour', async () => {
    const { toJSON } = await renderHeader(
      <MountainHeader amount="0" color="#123456" isAvailable={false} />,
    );

    const root = toJSON();
    if (!root || Array.isArray(root)) throw new Error('expected a single root node');
    expect(StyleSheet.flatten(root.props.style)).toEqual({ backgroundColor: '#123456' });
  });
});
