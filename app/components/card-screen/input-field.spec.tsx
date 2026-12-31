import { InputField, ValueStyle } from '@app/components/card-screen/input-field';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, StyleSheet } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  makeStyles:
    (
      factory: (theme: { colors: Record<string, string> }, props: object) => Record<string, object>,
    ) =>
    (props: object) =>
      factory(
        {
          colors: {
            accent: '#000',
            textOnBackground: '#111',
            textMuted: '#666',
            textDisabled: '#999',
            surfaceInteractive: '#F5F5F5',
            error: '#E00',
          },
        },
        props,
      ),
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#000',
        textMuted: '#666',
        textDisabled: '#999',
        error: '#E00',
      },
    },
  }),
  Icon: () => null,
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        validation: {
          required: () => 'This field is required',
          minChars: ({ min }: { min: number }) => `Must be at least ${min} characters`,
        },
      },
    },
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: ({ name, color }: { name: string; color: string }) => (
      <MockView testID={`icon-${name}`} accessibilityHint={color} />
    ),
  };
});

const flat = (style: unknown) => StyleSheet.flatten(style as object) as Record<string, unknown>;

type TreeNode = { props: { style?: unknown }; parent: TreeNode | null };

// The style of the nearest ancestor (the value row) that sets minHeight
const rowStyle = (node: TreeNode) => {
  let current: TreeNode | null = node.parent;
  while (current) {
    const style = flat(current.props.style);
    if (style?.minHeight !== undefined) return style;
    current = current.parent;
  }
  return undefined;
};

describe('InputField', () => {
  const defaultProps = {
    label: 'First name',
    value: 'Satoshi',
  };

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<InputField {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the label', async () => {
      const { getByText } = await render(<InputField {...defaultProps} />);

      expect(getByText('First name')).toBeTruthy();
    });

    it('displays the value', async () => {
      const { getByText } = await render(<InputField {...defaultProps} />);

      expect(getByText('Satoshi')).toBeTruthy();
    });

    it('displays both label and value together', async () => {
      const { getByText } = await render(<InputField {...defaultProps} />);

      expect(getByText('First name')).toBeTruthy();
      expect(getByText('Satoshi')).toBeTruthy();
    });
  });

  describe('different content', () => {
    it('renders with last name content', async () => {
      const { getByText } = await render(<InputField label="Last name" value="Nakamoto" />);

      expect(getByText('Last name')).toBeTruthy();
      expect(getByText('Nakamoto')).toBeTruthy();
    });

    it('renders with date of birth content', async () => {
      const { getByText } = await render(<InputField label="Date of birth" value="1971-01-03" />);

      expect(getByText('Date of birth')).toBeTruthy();
      expect(getByText('1971-01-03')).toBeTruthy();
    });

    it('renders with email content', async () => {
      const { getByText } = await render(
        <InputField label="Email address" value="satoshi@bitcoin.org" />,
      );

      expect(getByText('Email address')).toBeTruthy();
      expect(getByText('satoshi@bitcoin.org')).toBeTruthy();
    });

    it('renders with phone content', async () => {
      const { getByText } = await render(
        <InputField label="Phone number" value="+1 (555) 123-4567" />,
      );

      expect(getByText('Phone number')).toBeTruthy();
      expect(getByText('+1 (555) 123-4567')).toBeTruthy();
    });
  });

  describe('editable mode', () => {
    it('renders a TextInput when editable', async () => {
      const { getByLabelText } = await render(
        <InputField label="Full name" value="Satoshi" editable />,
      );

      expect(getByLabelText('Full name')).toBeTruthy();
    });

    it('calls onChangeText when text changes', async () => {
      const onChangeText = jest.fn();
      const { getByLabelText } = await render(
        <InputField label="Full name" value="Satoshi" onChangeText={onChangeText} />,
      );

      await fireEvent.changeText(getByLabelText('Full name'), 'Nakamoto');

      expect(onChangeText).toHaveBeenCalledWith('Nakamoto');
    });

    it('caps the input at maxLength', async () => {
      const { getByLabelText } = await render(
        <InputField label="Key name" value="" onChangeText={jest.fn()} maxLength={64} />,
      );

      expect(getByLabelText('Key name').props.maxLength).toBe(64);
    });

    it('displays the label in editable mode', async () => {
      const { getByText } = await render(
        <InputField label="Address" value="123 Main St" editable />,
      );

      expect(getByText('Address')).toBeTruthy();
    });

    it('calls onBlur with the current value when field loses focus', async () => {
      const onBlur = jest.fn();
      const { getByLabelText } = await render(
        <InputField label="Amount" value="1000" onBlur={onBlur} />,
      );
      await fireEvent.changeText(getByLabelText('Amount'), '2000');
      await fireEvent(getByLabelText('Amount'), 'blur');
      expect(onBlur).toHaveBeenCalledWith('2000');
    });

    it('shows formatted value when not focused and formatDisplay is provided', async () => {
      const { getByDisplayValue } = await render(
        <InputField
          label="Limit"
          value="1000"
          editable
          formatDisplay={(v) => `$${Intl.NumberFormat('en-US').format(Number(v))}`}
        />,
      );
      expect(getByDisplayValue('$1,000')).toBeTruthy();
    });

    it('shows raw value when focused and formatDisplay is provided', async () => {
      const { getByLabelText, getByDisplayValue } = await render(
        <InputField
          label="Limit"
          value="1000"
          editable
          formatDisplay={(v) => `$${Intl.NumberFormat('en-US').format(Number(v))}`}
        />,
      );
      await fireEvent(getByLabelText('Limit'), 'focus');
      expect(getByDisplayValue('1000')).toBeTruthy();
    });

    it('renders helper text when provided', async () => {
      const { getByText } = await render(
        <InputField label="Amount" value="100" editable helperText="Max $10,000 per day" />,
      );
      expect(getByText('Max $10,000 per day')).toBeTruthy();
    });

    it('reserves space for helper text when none provided', async () => {
      const { toJSON } = await render(<InputField label="Amount" value="100" editable />);
      const tree = JSON.stringify(toJSON());

      expect(tree).toContain('"minHeight":13');
      expect(tree).not.toContain('Max $10,000 per day');
    });

    it('drops the reserved helper line when reserveHelperLine is false', async () => {
      const { toJSON } = await render(
        <InputField label="Key name" value="" editable reserveHelperLine={false} />,
      );

      expect(JSON.stringify(toJSON())).not.toContain('"minHeight":13');
    });
  });

  describe('helper text', () => {
    it('renders helper text in read-only mode when provided', async () => {
      const { getByText } = await render(
        <InputField label="Name" value="Satoshi" helperText="This is your legal name" />,
      );
      expect(getByText('This is your legal name')).toBeTruthy();
    });

    it('does not render helper text in read-only mode when not provided', async () => {
      const { queryByText } = await render(<InputField label="Name" value="Satoshi" />);
      expect(queryByText('This is your legal name')).toBeNull();
    });

    /** A picker is never typed in or blurred, so its error cannot wait for that. */
    it("shows a picker's error at once, in the error style", async () => {
      const { getByText } = await render(
        <InputField label="State" value="TX" onPress={jest.fn()} errorMessage="Invalid" />,
      );

      expect(flat(getByText('Invalid').props.style).color).toBe('#E00');
    });

    it("shows a picker's error over its helper text", async () => {
      const { getByText, queryByText } = await render(
        <InputField
          label="State"
          value="TX"
          onPress={jest.fn()}
          helperText="Where the card goes"
          errorMessage="Invalid"
        />,
      );

      expect(getByText('Invalid')).toBeTruthy();
      expect(queryByText('Where the card goes')).toBeNull();
    });

    it("keeps a picker's helper text in the plain style without an error", async () => {
      const { getByText } = await render(
        <InputField
          label="State"
          value="NY"
          onPress={jest.fn()}
          helperText="Where the card goes"
        />,
      );

      expect(flat(getByText('Where the card goes').props.style).color).not.toBe('#E00');
    });
  });

  describe('edge cases', () => {
    it('renders with empty value', async () => {
      const { getByText } = await render(<InputField label="First name" value="" />);

      expect(getByText('First name')).toBeTruthy();
    });

    it('renders with long value', async () => {
      const longValue = 'This is a very long value that should still render correctly';
      const { getByText } = await render(<InputField label="Description" value={longValue} />);

      expect(getByText(longValue)).toBeTruthy();
    });

    it('renders with special characters in value', async () => {
      const { getByText } = await render(<InputField label="Name" value="José García-López" />);

      expect(getByText('José García-López')).toBeTruthy();
    });

    it('renders with numbers in value', async () => {
      const { getByText } = await render(<InputField label="ID" value="123456789" />);

      expect(getByText('123456789')).toBeTruthy();
    });
  });

  describe('rerender', () => {
    it('updates label when prop changes', async () => {
      const { getByText, queryByText, rerender } = await render(<InputField {...defaultProps} />);

      expect(getByText('First name')).toBeTruthy();

      await rerender(<InputField label="Last name" value="Satoshi" />);

      expect(getByText('Last name')).toBeTruthy();
      expect(queryByText('First name')).toBeNull();
    });

    it('updates value when prop changes', async () => {
      const { getByText, queryByText, rerender } = await render(<InputField {...defaultProps} />);

      expect(getByText('Satoshi')).toBeTruthy();

      await rerender(<InputField label="First name" value="Nakamoto" />);

      expect(getByText('Nakamoto')).toBeTruthy();
      expect(queryByText('Satoshi')).toBeNull();
    });

    it('updates both label and value when props change', async () => {
      const { getByText, rerender } = await render(<InputField {...defaultProps} />);

      expect(getByText('First name')).toBeTruthy();
      expect(getByText('Satoshi')).toBeTruthy();

      await rerender(<InputField label="Email" value="test@example.com" />);

      expect(getByText('Email')).toBeTruthy();
      expect(getByText('test@example.com')).toBeTruthy();
    });
  });

  describe('editable detection', () => {
    it('is read-only when neither editable, onBlur nor onChangeText is given', async () => {
      const { queryByLabelText, getByText } = await render(<InputField label="Name" value="Hal" />);

      expect(queryByLabelText('Name')).toBeNull();
      expect(getByText('Hal')).toBeTruthy();
    });

    it('becomes editable from onBlur alone', async () => {
      const { getByLabelText } = await render(
        <InputField label="Name" value="Hal" onBlur={jest.fn()} />,
      );

      expect(getByLabelText('Name').props.value).toBe('Hal');
    });

    it('uses the label as placeholder unless one is given', async () => {
      const { getByLabelText, rerender } = await render(
        <InputField label="City" value="" editable />,
      );

      expect(getByLabelText('City').props.placeholder).toBe('City');

      await rerender(<InputField label="City" value="" editable placeholder="e.g. Berlin" />);

      expect(getByLabelText('City').props.placeholder).toBe('e.g. Berlin');
    });

    it('passes the keyboard type through', async () => {
      const { getByLabelText } = await render(
        <InputField label="Zip" value="" editable keyboardType="number-pad" />,
      );

      expect(getByLabelText('Zip').props.keyboardType).toBe('number-pad');
    });
  });

  describe('syncing the value prop', () => {
    it('adopts a new value prop while not focused', async () => {
      const { getByLabelText, rerender } = await render(
        <InputField label="Name" value="Hal" editable />,
      );

      await rerender(<InputField label="Name" value="Finney" editable />);

      expect(getByLabelText('Name').props.value).toBe('Finney');
    });

    it('keeps what the user typed while focused', async () => {
      const { getByLabelText, rerender } = await render(
        <InputField label="Name" value="Hal" editable />,
      );

      await fireEvent(getByLabelText('Name'), 'focus');
      await fireEvent.changeText(getByLabelText('Name'), 'Typed');
      await rerender(<InputField label="Name" value="Finney" editable />);

      expect(getByLabelText('Name').props.value).toBe('Typed');
    });

    it('ignores value prop changes while disabled', async () => {
      const { getByLabelText, rerender } = await render(
        <InputField label="Name" value="Hal" editable disabled />,
      );

      await rerender(<InputField label="Name" value="Finney" editable disabled />);

      expect(getByLabelText('Name').props.value).toBe('Hal');
      expect(getByLabelText('Name').props.editable).toBe(false);
    });
  });

  describe('validation', () => {
    it('shows no error before the user has typed or blurred', async () => {
      const { queryByText } = await render(<InputField label="Name" value="" editable required />);

      expect(queryByText('This field is required')).toBeNull();
    });

    it('flags a required field left empty after blur', async () => {
      const { getByLabelText, getByText, getByTestId } = await render(
        <InputField label="Name" value="   " editable required />,
      );

      await fireEvent(getByLabelText('Name'), 'blur');

      expect(getByText('This field is required')).toBeTruthy();
      expect(getByTestId('icon-warning-circle').props.accessibilityHint).toBe('#E00');
      expect(flat(getByText('This field is required').props.style).color).toBe('#E00');
    });

    it('flags a value shorter than minLength after typing', async () => {
      const { getByLabelText, getByText } = await render(
        <InputField label="Name" value="" editable minLength={3} />,
      );

      await fireEvent.changeText(getByLabelText('Name'), ' ab ');

      expect(getByText('Must be at least 3 characters')).toBeTruthy();
    });

    it('does not apply minLength to an empty value', async () => {
      const validate = jest.fn(() => undefined);
      const { getByLabelText, queryByText } = await render(
        <InputField label="Name" value="x" editable minLength={3} validate={validate} />,
      );

      await fireEvent.changeText(getByLabelText('Name'), '');

      expect(queryByText('Must be at least 3 characters')).toBeNull();
      expect(validate).toHaveBeenCalledWith('');
    });

    it('runs the custom validator on the trimmed value and shows its message', async () => {
      const validate = jest.fn((v: string) => (v === 'bad' ? 'Not allowed' : undefined));
      const { getByLabelText, getByText } = await render(
        <InputField label="Name" value="" editable validate={validate} />,
      );

      await fireEvent.changeText(getByLabelText('Name'), '  bad  ');

      expect(validate).toHaveBeenLastCalledWith('bad');
      expect(getByText('Not allowed')).toBeTruthy();
    });

    it('shows the helper text when validation passes', async () => {
      const { getByLabelText, getByText, queryByTestId } = await render(
        <InputField label="Name" value="" editable helperText="Your legal name" />,
      );

      await fireEvent.changeText(getByLabelText('Name'), 'Hal');

      expect(getByText('Your legal name')).toBeTruthy();
      expect(queryByTestId('icon-warning-circle')).toBeNull();
      expect(flat(getByText('Your legal name').props.style).color).toBe('#111');
    });

    it('prefers an external errorMessage over its own rules once touched', async () => {
      const { getByLabelText, getByText, queryByText, rerender } = await render(
        <InputField label="Name" value="" editable required errorMessage="Server says no" />,
      );

      expect(queryByText('Server says no')).toBeNull();

      await fireEvent(getByLabelText('Name'), 'blur');

      expect(getByText('Server says no')).toBeTruthy();
      expect(queryByText('This field is required')).toBeNull();

      await rerender(<InputField label="Name" value="" editable required errorMessage="" />);

      // An empty external message suppresses the error and falls back to no helper text
      expect(queryByText('This field is required')).toBeNull();
      expect(queryByText('Server says no')).toBeNull();
    });

    it('validates the value prop once the field has turned read-only', async () => {
      const { getByLabelText, rerender, getByText } = await render(
        <InputField label="Name" value="ok" editable required helperText="hint" />,
      );

      await fireEvent(getByLabelText('Name'), 'blur');
      await rerender(<InputField label="Name" value="" required helperText="hint" />);

      // Read-only mode only renders helperText, but the error colours it
      expect(flat(getByText('hint').props.style).color).toBe('#E00');
    });

    it('marks the field as an error from the error prop alone', async () => {
      const { getByText, getByTestId } = await render(
        <InputField label="Name" value="Hal" editable error helperText="Check this" />,
      );

      expect(getByTestId('icon-warning-circle')).toBeTruthy();
      expect(flat(getByText('Check this').props.style).color).toBe('#E00');
    });
  });

  describe('trailing adornment', () => {
    it('shows the right icon in the primary colour', async () => {
      const { getByTestId } = await render(
        <InputField label="Name" value="Hal" editable rightIcon="pencil" />,
      );

      expect(getByTestId('icon-pencil').props.accessibilityHint).toBe('#000');
    });

    it('shows a spinner instead of the icon while loading', async () => {
      const ui = await render(
        <InputField label="Name" value="Hal" editable loading rightIcon="pencil" />,
      );

      expect(ui.queryByTestId('icon-pencil')).toBeNull();
      expect(ui.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    });

    it('dims the input row when disabled', async () => {
      const { getByLabelText } = await render(
        <InputField label="Name" value="Hal" editable disabled />,
      );

      expect(rowStyle(getByLabelText('Name'))).toMatchObject({
        minHeight: 50,
        opacity: 0.5,
      });
    });
  });

  describe('read-only press', () => {
    it('wraps the value in a button that calls onPress', async () => {
      const onPress = jest.fn();
      const { getByRole, getByTestId } = await render(
        <InputField label="Country" value="US" onPress={onPress} rightIcon="caret-down" />,
      );

      await fireEvent.press(getByRole('button', { name: 'Country' }));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(getByTestId('icon-caret-down')).toBeTruthy();
    });

    it('has no button when onPress is not given', async () => {
      const { queryByRole } = await render(<InputField label="Country" value="US" />);

      expect(queryByRole('button')).toBeNull();
    });

    it('forwards testID to the container in both modes', async () => {
      const { getByTestId, rerender } = await render(
        <InputField label="Country" value="US" testID="field" />,
      );
      expect(getByTestId('field')).toBeTruthy();

      await rerender(<InputField label="Country" value="US" editable testID="field" />);
      expect(getByTestId('field')).toBeTruthy();
    });
  });

  describe('value styles', () => {
    const valueStyleOf = async (ui: React.ReactElement) =>
      flat((await render(ui)).getByText('V').props.style);

    it('renders bold default values in black', async () => {
      expect(await valueStyleOf(<InputField label="L" value="V" />)).toMatchObject({
        color: '#111',
        fontSize: 14,
        fontFamily: fonts.bold,
        lineHeight: 20,
      });
    });

    it('renders regular values in grey', async () => {
      expect(
        await valueStyleOf(<InputField label="L" value="V" valueStyle={ValueStyle.Regular} />),
      ).toMatchObject({
        color: '#666',
        fontSize: 16,
        fontFamily: fonts.regular,
        lineHeight: 22,
      });
    });

    it('renders large values bigger and taller', async () => {
      const ui = await render(
        <InputField label="L" value="V" size="large" valueStyle={ValueStyle.Regular} />,
      );

      expect(flat(ui.getByText('V').props.style)).toMatchObject({
        color: '#111',
        fontSize: 18,
        fontFamily: fonts.regular,
        lineHeight: 24,
      });
      expect(rowStyle(ui.getByText('V'))).toMatchObject({
        minHeight: 52,
        paddingVertical: 14,
      });
    });

    it('uses the compact container by default', async () => {
      const ui = await render(<InputField label="L" value="V" />);

      expect(rowStyle(ui.getByText('V'))).toMatchObject({
        minHeight: 50,
        paddingVertical: 5,
      });
    });
  });
});
