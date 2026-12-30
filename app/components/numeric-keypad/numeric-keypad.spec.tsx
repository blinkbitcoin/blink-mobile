import { NumericKey, NumericKeypad } from '@app/components/numeric-keypad';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    accent: '#F7931A',
    textDisabled: '#999999',
    neutral: '#CCCCCC',
    textOnBackground: '#000000',
  };
  return {
    Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
    useTheme: () => ({ theme: { colors } }),
    // Run the real style factory so the styles the keys pick are the module's own
    makeStyles: (factory: (theme: { colors: typeof colors }) => Record<string, object>) => () =>
      factory({ colors }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={color}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { Accessibility: { deleteKey: () => 'Delete' } } }),
}));

describe('NumericKeypad', () => {
  const mockOnKeyPress = jest.fn();

  const defaultProps = {
    onKeyPress: mockOnKeyPress,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<NumericKeypad {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('renders all numeric keys 0-9', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      const numericKeys = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      numericKeys.forEach((key) => {
        expect(getByTestId(`NumericKey-${key}`)).toBeTruthy();
      });
    });

    it('renders decimal key', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByTestId('NumericKey-.')).toBeTruthy();
    });

    it('renders backspace key', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByTestId('NumericKey-⌫')).toBeTruthy();
    });

    it('names each key: a digit by itself, backspace by what it does', async () => {
      const { getByLabelText, getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByLabelText('Delete')).toBe(getByTestId('NumericKey-⌫'));
      expect(getByLabelText('7')).toBe(getByTestId('NumericKey-7'));
    });

    it('renders backspace icon', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByTestId('blink-icon-back-space')).toBeTruthy();
    });

    it('displays numeric values on keys', async () => {
      const { getByText } = await render(<NumericKeypad {...defaultProps} />);

      const numericValues = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      numericValues.forEach((value) => {
        expect(getByText(String(value))).toBeTruthy();
      });
    });

    it('displays decimal point', async () => {
      const { getByText } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByText('.')).toBeTruthy();
    });
  });

  describe('key press interactions', () => {
    it('calls onKeyPress with correct value when key 1 is pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-1'));

      expect(mockOnKeyPress).toHaveBeenCalledWith('1');
    });

    it('calls onKeyPress with correct value when key 0 is pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-0'));

      expect(mockOnKeyPress).toHaveBeenCalledWith('0');
    });

    it('calls onKeyPress with correct value when decimal is pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-.'));

      expect(mockOnKeyPress).toHaveBeenCalledWith('.');
    });

    it('calls onKeyPress with correct value when backspace is pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-⌫'));

      expect(mockOnKeyPress).toHaveBeenCalledWith('⌫');
    });

    it('calls onKeyPress for each key press', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-2'));
      await fireEvent.press(getByTestId('NumericKey-3'));

      expect(mockOnKeyPress).toHaveBeenCalledTimes(3);
      expect(mockOnKeyPress).toHaveBeenNthCalledWith(1, '1');
      expect(mockOnKeyPress).toHaveBeenNthCalledWith(2, '2');
      expect(mockOnKeyPress).toHaveBeenNthCalledWith(3, '3');
    });
  });

  describe('disabled state', () => {
    it('does not call onKeyPress when disabled', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} disabled={true} />);

      await fireEvent.press(getByTestId('NumericKey-1'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();
    });

    it('does not call onKeyPress on any key when disabled', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} disabled={true} />);

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-.'));
      await fireEvent.press(getByTestId('NumericKey-⌫'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();
    });
  });

  describe('disabled keys', () => {
    it('does not call onKeyPress for disabled decimal key', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey.Decimal]} />,
      );

      await fireEvent.press(getByTestId('NumericKey-.'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();
    });

    it('does not call onKeyPress for disabled backspace key', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey.Backspace]} />,
      );

      await fireEvent.press(getByTestId('NumericKey-⌫'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();
    });

    it('does not call onKeyPress for disabled numeric key', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey[5]]} />,
      );

      await fireEvent.press(getByTestId('NumericKey-5'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();
    });

    it('allows pressing non-disabled keys when some keys are disabled', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey.Decimal]} />,
      );

      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      expect(mockOnKeyPress).toHaveBeenCalledTimes(2);
    });

    it('handles multiple disabled keys', async () => {
      const { getByTestId } = await render(
        <NumericKeypad
          {...defaultProps}
          disabledKeys={[NumericKey.Decimal, NumericKey.Backspace, NumericKey[0]]}
        />,
      );

      await fireEvent.press(getByTestId('NumericKey-.'));
      await fireEvent.press(getByTestId('NumericKey-⌫'));
      await fireEvent.press(getByTestId('NumericKey-0'));

      expect(mockOnKeyPress).not.toHaveBeenCalled();

      await fireEvent.press(getByTestId('NumericKey-1'));

      expect(mockOnKeyPress).toHaveBeenCalledWith('1');
    });
  });

  describe('NumericKey constant', () => {
    it('has correct numeric values', () => {
      expect(NumericKey[0]).toBe('0');
      expect(NumericKey[1]).toBe('1');
      expect(NumericKey[9]).toBe('9');
    });

    it('has correct special values', () => {
      expect(NumericKey.Decimal).toBe('.');
      expect(NumericKey.Backspace).toBe('⌫');
    });
  });

  describe('key layout', () => {
    it('renders 12 keys total', async () => {
      const { getAllByTestId } = await render(<NumericKeypad {...defaultProps} />);

      const keys = getAllByTestId(/^NumericKey-/);
      expect(keys).toHaveLength(12);
    });
  });

  describe('backspace icon color', () => {
    it('renders backspace icon with primary color when not disabled', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      const icon = getByTestId('blink-icon-back-space');
      expect(icon.props.accessibilityHint).toBe('#F7931A');
    });

    it('renders backspace icon with grey color when disabled', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} disabled={true} />);

      const icon = getByTestId('blink-icon-back-space');
      expect(icon.props.accessibilityHint).toBe('#999999');
    });

    it('renders backspace icon with grey color when in disabledKeys', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey.Backspace]} />,
      );

      const icon = getByTestId('blink-icon-back-space');
      expect(icon.props.accessibilityHint).toBe('#999999');
    });
  });

  describe('rerender', () => {
    it('handles onKeyPress callback change', async () => {
      const newMockOnKeyPress = jest.fn();
      const { getByTestId, rerender } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-1'));
      expect(mockOnKeyPress).toHaveBeenCalledTimes(1);

      await rerender(<NumericKeypad onKeyPress={newMockOnKeyPress} />);

      await fireEvent.press(getByTestId('NumericKey-2'));
      expect(newMockOnKeyPress).toHaveBeenCalledWith('2');
    });

    it('handles disabled state change', async () => {
      const { getByTestId, rerender } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-1'));
      expect(mockOnKeyPress).toHaveBeenCalledTimes(1);

      await rerender(<NumericKeypad {...defaultProps} disabled={true} />);

      await fireEvent.press(getByTestId('NumericKey-2'));
      expect(mockOnKeyPress).toHaveBeenCalledTimes(1);
    });

    it('handles disabledKeys change', async () => {
      const { getByTestId, rerender } = await render(<NumericKeypad {...defaultProps} />);

      await fireEvent.press(getByTestId('NumericKey-.'));
      expect(mockOnKeyPress).toHaveBeenCalledTimes(1);

      await rerender(<NumericKeypad {...defaultProps} disabledKeys={[NumericKey.Decimal]} />);

      await fireEvent.press(getByTestId('NumericKey-.'));
      expect(mockOnKeyPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('key styles', () => {
    const keyStyle = {
      flex: 1,
      minHeight: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#CCCCCC',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 10,
    };

    // The host view carries the style Pressable resolved for its current pressed
    // state; a responder grant puts Pressability into the pressed state.
    const holdDown = async (hostKey: Parameters<typeof fireEvent>[0]) =>
      fireEvent(hostKey, 'responderGrant', {
        nativeEvent: {
          changedTouches: [],
          identifier: 0,
          locationX: 0,
          locationY: 0,
          pageX: 0,
          pageY: 0,
          target: 0,
          timestamp: Date.now(),
          touches: [],
        },
        currentTarget: { measure: () => {} },
        persist: () => {},
        dispatchConfig: { registrationName: 'onResponderGrant' },
      });

    it('uses the plain key style when enabled and not pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      expect(getByTestId('NumericKey-1').props.style).toEqual(keyStyle);
    });

    it('adds the pressed background while an enabled key is pressed', async () => {
      const { getByTestId } = await render(<NumericKeypad {...defaultProps} />);

      await holdDown(getByTestId('NumericKey-1'));

      expect(getByTestId('NumericKey-1').props.style).toEqual([
        keyStyle,
        { backgroundColor: '#CCCCCC' },
      ]);
    });

    it('uses the dimmed style for a disabled key even while pressed', async () => {
      const { getByTestId } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey[1]]} />,
      );

      expect(getByTestId('NumericKey-1').props.style).toEqual([keyStyle, { opacity: 0.5 }]);
      await holdDown(getByTestId('NumericKey-1'));

      expect(getByTestId('NumericKey-1').props.style).toEqual([keyStyle, { opacity: 0.5 }]);
    });

    it('greys out the digit text of a disabled key', async () => {
      const { getByText } = await render(
        <NumericKeypad {...defaultProps} disabledKeys={[NumericKey[7]]} />,
      );

      expect(getByText('7').props.style).toEqual([
        expect.objectContaining({ fontSize: 28, color: '#000000' }),
        { color: '#999999' },
      ]);
      expect(getByText('8').props.style).toEqual(
        expect.objectContaining({ fontSize: 28, color: '#000000' }),
      );
    });
  });
});
