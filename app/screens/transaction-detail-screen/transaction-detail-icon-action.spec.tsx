import theme from '@app/rne-theme/theme';
import { IconAction } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const renderAction = async (onPress: () => void) =>
  render(
    <ThemeProvider theme={theme}>
      <IconAction name="copy-paste" label="Copy Hash" onPress={onPress} />
    </ThemeProvider>,
  );

describe('IconAction', () => {
  // Regression guard for #3732: the copy / open-in-explorer icons in the
  // transaction detail rows must actually fire their handler when tapped.
  // Before the fix the handler was dropped (TouchableWithoutFeedback +
  // BlinkIcon), so pressing did nothing.
  it('calls onPress when the icon is pressed', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderAction(onPress);

    await fireEvent.press(getByTestId('copy-paste'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is a button named by its label', async () => {
    const { getByRole } = await renderAction(jest.fn());

    expect(getByRole('button', { name: 'Copy Hash' })).toBeTruthy();
  });
});
