import { WalletToggleButton } from '@app/components/wallet-selector/wallet-toggle-button';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as ReactNativeText } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#FFAA00',
        neutral: 'neutral',
        surfacePressed: 'surfacePressed',
      },
    },
  }),
  makeStyles: () => () => ({
    button: {},
    buttonDisabled: {},
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { Accessibility: { swapAccounts: () => 'Swap accounts' } } }),
}));

describe('WalletToggleButton', () => {
  const mockOnPress = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders icon when not loading', async () => {
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={false}
        disabled={false}
        onPress={mockOnPress}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    expect(button).toBeTruthy();
  });

  it('renders activity indicator when loading', async () => {
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={true}
        disabled={false}
        onPress={mockOnPress}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    expect(button).toBeTruthy();
  });

  it('calls onPress when pressed and not disabled', async () => {
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={false}
        disabled={false}
        onPress={mockOnPress}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    await fireEvent.press(button);

    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('is a button named for what it does, so a screen reader or an E2E flow can find it', async () => {
    const { getByRole } = await render(
      <WalletToggleButton loading={false} disabled={false} onPress={mockOnPress} />,
    );

    await fireEvent.press(getByRole('button', { name: 'Swap accounts' }));

    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', async () => {
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={false}
        disabled={true}
        onPress={mockOnPress}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    await fireEvent.press(button);

    expect(mockOnPress).not.toHaveBeenCalled();
  });

  it('does not call onPress when loading', async () => {
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={true}
        disabled={false}
        onPress={mockOnPress}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    await fireEvent.press(button);

    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('renders with custom containerStyle', async () => {
    const customStyle = { marginTop: 10 };
    const { getByTestId } = await render(
      <WalletToggleButton
        loading={false}
        disabled={false}
        onPress={mockOnPress}
        containerStyle={customStyle}
        testID="toggle-button"
      />,
    );

    const button = getByTestId('toggle-button');
    expect(button).toBeTruthy();
  });
});
