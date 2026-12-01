import { TelegramLoginButton } from '@app/components/telegram-login/telegram-button';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const renderButton = (props: React.ComponentProps<typeof TelegramLoginButton>) =>
  render(
    <ThemeProvider theme={theme}>
      <TelegramLoginButton {...props} />
    </ThemeProvider>,
  );

type HostNode = ReturnType<ReturnType<typeof renderButton>['getByRole']>;

// The first host View inside the pressable carries the button's surface style
const surfaceOf = (button: HostNode) =>
  button.find((node) => node !== button && (node.type as unknown) === 'View');

describe('TelegramLoginButton', () => {
  it('uses a string title as its test id and accessibility label', () => {
    const { getByTestId, getByText } = renderButton({ title: 'Login with Telegram' });

    const button = getByTestId('Login with Telegram');
    expect(button.props.accessibilityLabel).toBe('Login with Telegram');
    expect(getByText('Login with Telegram')).toHaveStyle({
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '600',
      color: '#FFFFFF',
    });
  });

  it('does not derive a test id when the title is not a string', () => {
    const { getByRole, getByText } = renderButton({ title: <Text>Custom title</Text> });

    expect(getByText('Custom title')).toBeTruthy();
    expect(getByRole('button').props.testID).toBeUndefined();
  });

  it('shows the Telegram icon in the title color, left of the title', () => {
    const { getByTestId } = renderButton({ title: 'Login with Telegram' });

    const icon = getByTestId('icon-telegram');
    expect(icon.props).toEqual(
      expect.objectContaining({
        width: 26,
        height: 26,
        color: '#FFFFFF',
        style: { marginRight: 10 },
      }),
    );
  });

  it('draws the Telegram blue surface', () => {
    const { getByRole } = renderButton({ title: 'Login with Telegram' });

    expect(surfaceOf(getByRole('button'))).toHaveStyle({
      backgroundColor: '#229ED9',
      minHeight: 50,
      borderRadius: 8,
      paddingHorizontal: 16,
    });
  });

  // Looks off: {...props} is spread last, so it overrides the merged buttonStyle array
  it('drops its own surface style when the caller passes a button style', () => {
    const { getByRole } = renderButton({
      title: 'Login with Telegram',
      buttonStyle: { marginTop: 4 },
    });

    const surface = surfaceOf(getByRole('button'));
    expect(surface).toHaveStyle({ marginTop: 4, backgroundColor: '#fc5805' });
    expect(surface).not.toHaveStyle({ minHeight: 50 });
  });

  // Looks off: {...props} is spread last, so it overrides the merged titleStyle array
  it('drops its own title style when the caller passes a title style', () => {
    const { getByText } = renderButton({
      title: 'Login with Telegram',
      titleStyle: { fontSize: 14 },
    });

    const title = getByText('Login with Telegram');
    expect(title).toHaveStyle({ fontSize: 14 });
    expect(title).not.toHaveStyle({ lineHeight: 24 });
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByRole } = renderButton({ title: 'Login with Telegram', onPress });

    fireEvent.press(getByRole('button'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disables itself with a pale blue surface while loading', () => {
    const onPress = jest.fn();
    const { getByRole } = renderButton({
      title: 'Login with Telegram',
      loading: true,
      onPress,
    });

    const button = getByRole('button');
    expect(button.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(surfaceOf(button)).toHaveStyle({ backgroundColor: '#A1CFE6', opacity: 1 });

    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('lets an explicit disabled prop win over loading', () => {
    const { getByRole } = renderButton({
      title: 'Login with Telegram',
      loading: true,
      disabled: false,
    });

    expect(getByRole('button').props.accessibilityState).toEqual({
      disabled: false,
      busy: true,
    });
  });

  it('greys the title when disabled', () => {
    const { getByText } = renderButton({ title: 'Login with Telegram', disabled: true });

    expect(getByText('Login with Telegram')).toHaveStyle({ color: '#AEAEB8' });
  });
});
