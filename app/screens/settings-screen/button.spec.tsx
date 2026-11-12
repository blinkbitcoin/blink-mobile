import { dark, light } from '@app/rne-theme/colors';
import { SettingsButton } from '@app/screens/settings-screen/button';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

type Variant = 'warning' | 'danger' | 'critical';

const renderButton = async (variant: Variant, loading?: boolean, onPress = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <SettingsButton title="Log out" onPress={onPress} variant={variant} loading={loading} />
    </ThemeProvider>,
  );

const titleColor = () => StyleSheet.flatten(screen.getByText('Log out').props.style).color;

// The themed Button wraps the title in the view that carries buttonStyle, so
// walk up from the title to the nearest host view with a background colour
const buttonBackground = () => {
  let node = screen.getByText('Log out').parent;
  while (node) {
    const { backgroundColor } = StyleSheet.flatten(node.props.style) ?? {};
    if (backgroundColor) return backgroundColor;
    node = node.parent;
  }
  return undefined;
};

describe('SettingsButton', () => {
  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();
    await renderButton('warning', false, onPress);

    await fireEvent.press(screen.getByTestId('Log out'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('uses the primary title colour for the warning variant', async () => {
    await renderButton('warning');

    expect(titleColor()).toBe(light.accent);
    expect(buttonBackground()).toBe(light.surfaceInteractive);
  });

  it('uses the red title colour for the danger variant', async () => {
    await renderButton('danger');

    expect(titleColor()).toBe(light.error);
    expect(buttonBackground()).toBe(light.surfaceInteractive);
  });

  it('uses a white title on a red button for the critical variant', async () => {
    await renderButton('critical');

    expect(titleColor()).toBe('white');
    expect(buttonBackground()).toBe(light.error);
  });

  it('renders a skeleton instead of the button while loading', async () => {
    await renderButton('danger', true);

    expect(screen.queryByText('Log out')).toBeNull();
    expect(screen.queryByTestId('Log out')).toBeNull();
  });
});
