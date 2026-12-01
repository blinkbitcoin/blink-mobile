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

const renderButton = (props: AmountInputButtonProps = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <AmountInputButton testID="amount-button" {...props} />
    </ThemeProvider>,
  );

/** The background the button paints, at rest or held down. */
const resolvedStyle = (
  view: ReturnType<typeof renderButton>,
  pressed: boolean,
): Record<string, unknown> => {
  const button = view.getByTestId('amount-button');
  // Pressable only flips its pressed state from the responder events, not from
  // a synthetic pressIn, so start a touch the way the responder system does.
  if (pressed) {
    act(() => {
      fireEvent(button, 'responderGrant', {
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
  it('shows the value when there is one', () => {
    const { getByText, queryByText } = renderButton({
      value: '$10.00',
      placeholder: 'Tap to set amount',
    });

    expect(getByText('$10.00')).toBeTruthy();
    expect(queryByText('Tap to set amount')).toBeNull();
  });

  it('falls back to the placeholder, then to an empty string', () => {
    const { getByText } = renderButton({ placeholder: 'Tap to set amount' });
    expect(getByText('Tap to set amount')).toBeTruthy();

    const { getByTestId } = renderButton({ primaryTextTestProps: 'primary' });
    expect(getByTestId('primary').props.children).toBe('');
  });

  it('puts the test props on the primary text only when asked to', () => {
    const { getByTestId } = renderButton({
      value: '$1.00',
      primaryTextTestProps: 'Amount Input Button Amount',
    });

    const primary = getByTestId('Amount Input Button Amount');
    expect(primary.props.children).toBe('$1.00');
    expect(primary.props.accessibilityLabel).toBe('Amount Input Button Amount');

    const { queryByLabelText } = renderButton({ value: '$1.00' });
    expect(queryByLabelText('Amount Input Button Amount')).toBeNull();
  });

  it('shows the secondary value under the primary one', () => {
    const { getByText } = renderButton({ value: '$1.00', secondaryValue: '1,000 SAT' });

    expect(getByText('1,000 SAT')).toBeTruthy();
  });

  it('renders no secondary line without a secondary value', () => {
    const { queryByText } = renderButton({ value: '$1.00' });

    expect(queryByText('1,000 SAT')).toBeNull();
  });

  it('hides both values when disabled values are not to be shown', () => {
    const { queryByText, getByText } = renderButton({
      value: '$1.00',
      secondaryValue: '1,000 SAT',
      placeholder: 'Tap to set amount',
      showValuesIfDisabled: false,
    });

    expect(queryByText('$1.00')).toBeNull();
    expect(queryByText('1,000 SAT')).toBeNull();
    expect(getByText('Tap to set amount')).toBeTruthy();
  });

  it('renders the requested icon', () => {
    const { getByTestId } = renderButton({ value: '$1.00', iconName: 'pencil' });

    expect(getByTestId('icon-pencil')).toBeTruthy();
  });

  it('renders no icon without an icon name', () => {
    const { queryByTestId } = renderButton({ value: '$1.00' });

    expect(queryByTestId('icon-pencil')).toBeNull();
    expect(queryByTestId('icon-info')).toBeNull();
  });

  it('colours the texts with the error colour when in error', () => {
    const { getByText } = renderButton({
      value: '$1.00',
      secondaryValue: '1,000 SAT',
      iconName: 'info',
      error: true,
    });

    expect(StyleSheet.flatten(getByText('$1.00').props.style).color).toBe(colors.error);
    expect(StyleSheet.flatten(getByText('1,000 SAT').props.style).color).toBe(colors.error);
  });

  it('leaves the texts in the default colour when not in error', () => {
    const { getByText } = renderButton({ value: '$1.00', secondaryValue: '1,000 SAT' });

    expect(StyleSheet.flatten(getByText('$1.00').props.style).color).not.toBe(colors.error);
    expect(StyleSheet.flatten(getByText('1,000 SAT').props.style).color).not.toBe(colors.error);
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderButton({ value: '$1.00', onPress });

    fireEvent.press(getByTestId('amount-button'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderButton({ value: '$1.00', onPress, disabled: true });

    fireEvent.press(getByTestId('amount-button'));

    expect(onPress).not.toHaveBeenCalled();
  });

  describe('background style', () => {
    it('uses the error background when in error, even when pressed or disabled', () => {
      const view = renderButton({ error: true, disabled: true });

      expect(resolvedStyle(view, true)).toMatchObject({ backgroundColor: colors.error9 });
      expect(resolvedStyle(view, true).opacity).toBeUndefined();
    });

    it('dims the button while pressed', () => {
      const view = renderButton();

      expect(resolvedStyle(view, true)).toMatchObject({
        backgroundColor: colors.grey5,
        opacity: 0.5,
      });
    });

    it('dims the button when disabled', () => {
      const view = renderButton({ disabled: true });

      expect(resolvedStyle(view, false)).toMatchObject({
        backgroundColor: colors.grey5,
        opacity: 0.5,
      });
    });

    it('uses the plain background at rest', () => {
      const view = renderButton();

      const style = resolvedStyle(view, false);
      expect(style).toMatchObject({ backgroundColor: colors.grey5 });
      expect(style.opacity).toBeUndefined();
    });

    it('is taller when big, which is the default', () => {
      expect(resolvedStyle(renderButton(), false)).toMatchObject({
        minHeight: 60,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 8,
        justifyContent: 'center',
      });
      expect(resolvedStyle(renderButton({ big: false }), false)).toMatchObject({
        minHeight: 50,
      });
    });
  });
});
