import {
  AmountInputButton,
  type AmountInputButtonProps,
} from '@app/components/amount-input/amount-input-button';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

const { lightColors } = theme;
if (!lightColors) throw new Error('theme defines no light colors');
const colors = lightColors;

const renderButton = async (props: AmountInputButtonProps = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <AmountInputButton testID="amount-button" {...props} />
    </ThemeProvider>,
  );

/** The background the button paints, at rest or held down. */
const resolvedStyle = async (
  view: Awaited<ReturnType<typeof renderButton>>,
  pressed: boolean,
): Promise<Record<string, unknown>> => {
  const button = view.getByTestId('amount-button');
  // Pressable only flips its pressed state from the responder events, not from
  // a synthetic pressIn, so start a touch the way the responder system does.
  if (pressed) {
    await act(async () => {
      await fireEvent(button, 'responderGrant', {
        persist: () => undefined,
        currentTarget: { measure: () => undefined },
        nativeEvent: {
          touches: [],
          changedTouches: [],
          pageX: 0,
          pageY: 0,
          timestamp: 0,
        },
      });
    });
  }
  return StyleSheet.flatten(view.getByTestId('amount-button').props.style);
};

describe('AmountInputButton', () => {
  it('shows the value when there is one', async () => {
    const { getByText, queryByText } = await renderButton({
      value: '$10.00',
      placeholder: 'Tap to set amount',
    });

    expect(getByText('$10.00')).toBeTruthy();
    expect(queryByText('Tap to set amount')).toBeNull();
  });

  it('falls back to the placeholder, then to an empty string', async () => {
    const { getByText } = await renderButton({ placeholder: 'Tap to set amount' });
    expect(getByText('Tap to set amount')).toBeTruthy();

    const { getByTestId } = await renderButton({ primaryTextTestProps: 'primary' });
    expect(getByTestId('primary').props.children).toBe('');
  });

  it('puts the test props on the primary text only when asked to', async () => {
    const { getByTestId } = await renderButton({
      value: '$1.00',
      primaryTextTestProps: 'Amount Input Button Amount',
    });

    const primary = getByTestId('Amount Input Button Amount');
    expect(primary.props.children).toBe('$1.00');
    expect(primary.props.accessibilityLabel).toBeUndefined();

    const { queryByTestId } = await renderButton({ value: '$1.00' });
    expect(queryByTestId('Amount Input Button Amount')).toBeNull();
  });

  it('shows the secondary value under the primary one', async () => {
    const { getByText } = await renderButton({ value: '$1.00', secondaryValue: '1,000 SAT' });

    expect(getByText('1,000 SAT')).toBeTruthy();
  });

  it('renders no secondary line without a secondary value', async () => {
    const { queryByText } = await renderButton({ value: '$1.00' });

    expect(queryByText('1,000 SAT')).toBeNull();
  });

  it('hides both values when disabled values are not to be shown', async () => {
    const { queryByText, getByText } = await renderButton({
      value: '$1.00',
      secondaryValue: '1,000 SAT',
      placeholder: 'Tap to set amount',
      showValuesIfDisabled: false,
    });

    expect(queryByText('$1.00')).toBeNull();
    expect(queryByText('1,000 SAT')).toBeNull();
    expect(getByText('Tap to set amount')).toBeTruthy();
  });

  it('renders the requested icon', async () => {
    const { getByTestId } = await renderButton({ value: '$1.00', iconName: 'pencil' });

    expect(getByTestId('icon-pencil')).toBeTruthy();
  });

  it('renders no icon without an icon name', async () => {
    const { queryByTestId } = await renderButton({ value: '$1.00' });

    expect(queryByTestId('icon-pencil')).toBeNull();
    expect(queryByTestId('icon-info')).toBeNull();
  });

  it('colours the texts with the error colour when in error', async () => {
    const { getByText } = await renderButton({
      value: '$1.00',
      secondaryValue: '1,000 SAT',
      iconName: 'info',
      error: true,
    });

    expect(StyleSheet.flatten(getByText('$1.00').props.style).color).toBe(colors.error);
    expect(StyleSheet.flatten(getByText('1,000 SAT').props.style).color).toBe(colors.error);
  });

  it('leaves the texts in the default colour when not in error', async () => {
    const { getByText } = await renderButton({ value: '$1.00', secondaryValue: '1,000 SAT' });

    expect(StyleSheet.flatten(getByText('$1.00').props.style).color).not.toBe(colors.error);
    expect(StyleSheet.flatten(getByText('1,000 SAT').props.style).color).not.toBe(colors.error);
  });

  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderButton({ value: '$1.00', onPress });

    await fireEvent.press(getByTestId('amount-button'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderButton({ value: '$1.00', onPress, disabled: true });

    await fireEvent.press(getByTestId('amount-button'));

    expect(onPress).not.toHaveBeenCalled();
  });

  describe('background style', () => {
    it('uses the error background when in error, even when pressed or disabled', async () => {
      const view = await renderButton({ error: true, disabled: true });

      expect(await resolvedStyle(view, true)).toMatchObject({
        backgroundColor: colors.errorBackground,
      });
      expect((await resolvedStyle(view, true)).opacity).toBeUndefined();
    });

    it('dims the button while pressed', async () => {
      const view = await renderButton();

      expect(await resolvedStyle(view, true)).toMatchObject({
        backgroundColor: colors.surfaceInteractive,
        opacity: 0.5,
      });
    });

    it('dims the button when disabled', async () => {
      const view = await renderButton({ disabled: true });

      expect(await resolvedStyle(view, false)).toMatchObject({
        backgroundColor: colors.surfaceInteractive,
        opacity: 0.5,
      });
    });

    it('uses the plain background at rest', async () => {
      const view = await renderButton();

      const style = await resolvedStyle(view, false);
      expect(style).toMatchObject({ backgroundColor: colors.surfaceInteractive });
      expect(style.opacity).toBeUndefined();
    });

    it('is taller when big, which is the default', async () => {
      expect(await resolvedStyle(await renderButton(), false)).toMatchObject({
        minHeight: 60,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 12,
        justifyContent: 'center',
      });
      expect(await resolvedStyle(await renderButton({ big: false }), false)).toMatchObject({
        minHeight: 50,
      });
    });
  });
});
