import { WarningBanner } from '@app/components/warning-banner/warning-banner';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, size, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={`${size}|${color}`}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

const renderWithTheme = async (component: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{component}</ThemeProvider>);

describe('WarningBanner', () => {
  it('renders its children as the banner text', async () => {
    const label = 'Back up your wallet';
    const { getByText } = await renderWithTheme(<WarningBanner>{label}</WarningBanner>);

    expect(getByText('Back up your wallet')).toBeTruthy();
  });

  it("shows an 18px warning icon in the theme's warning colour", async () => {
    const label = 'Careful';
    const { getByTestId } = await renderWithTheme(<WarningBanner>{label}</WarningBanner>);

    expect(getByTestId('blink-icon-warning').props.accessibilityHint).toBe('18|#E18E02');
  });

  it('colours the text with the warning colour and tail-ellipsizes it', async () => {
    const label = 'Careful';
    const { getByText } = await renderWithTheme(<WarningBanner>{label}</WarningBanner>);
    const text = getByText('Careful');

    expect(text.props.ellipsizeMode).toBe('tail');
    expect(text).toHaveStyle({ color: '#E18E02', flex: 1 });
  });

  it('passes numberOfLines through to the text', async () => {
    const label = 'Long warning';
    const { getByText } = await renderWithTheme(
      <WarningBanner numberOfLines={2}>{label}</WarningBanner>,
    );

    expect(getByText('Long warning').props.numberOfLines).toBe(2);
  });

  it('leaves numberOfLines unset when not given', async () => {
    const label = 'Short';
    const { getByText } = await renderWithTheme(<WarningBanner>{label}</WarningBanner>);

    expect(getByText('Short').props.numberOfLines).toBeUndefined();
  });
});
