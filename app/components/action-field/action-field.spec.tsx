import { ActionField } from '@app/components/action-field';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, size }: { name: string; size: number }) => (
    <View testID={`icon-${name}`} accessibilityLabel={`icon-size-${size}`} />
  ),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        textOnBackground: '#000000',
        textDisabled: '#999999',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    label: {},
    valueContainer: {},
    value: {},
    actionButton: {},
  }),
}));

describe('ActionField', () => {
  const mockOnAction = jest.fn();

  const defaultProps = {
    value: 'Test value',
    onAction: mockOnAction,
    icon: 'copy-paste' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<ActionField {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the value correctly', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} />);

      expect(getByText('Test value')).toBeTruthy();
    });

    it('displays the icon', async () => {
      const { getByTestId } = await render(<ActionField {...defaultProps} />);

      expect(getByTestId('icon-copy-paste')).toBeTruthy();
    });

    it('renders with different icon', async () => {
      const { getByTestId } = await render(<ActionField {...defaultProps} icon="pencil" />);

      expect(getByTestId('icon-pencil')).toBeTruthy();
    });

    it('does not display label when not provided', async () => {
      const { queryByText } = await render(<ActionField {...defaultProps} />);

      expect(queryByText('Label')).toBeNull();
    });
  });

  describe('with label', () => {
    it('displays the label when provided', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} label="Test Label" />);

      expect(getByText('Test Label')).toBeTruthy();
    });

    it('displays both label and value', async () => {
      const { getByText } = await render(
        <ActionField {...defaultProps} label="Card Number" value="1234 5678" />,
      );

      expect(getByText('Card Number')).toBeTruthy();
      expect(getByText('1234 5678')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onAction when pressed', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} />);

      await fireEvent.press(getByText('Test value'));

      expect(mockOnAction).toHaveBeenCalledTimes(1);
    });

    it('calls onAction multiple times on multiple presses', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} />);

      await fireEvent.press(getByText('Test value'));
      await fireEvent.press(getByText('Test value'));
      await fireEvent.press(getByText('Test value'));

      expect(mockOnAction).toHaveBeenCalledTimes(3);
    });
  });

  describe('placeholder / disabled state', () => {
    it('shows placeholder when value is null', async () => {
      const { getByText } = await render(
        <ActionField {...defaultProps} value={null} onAction={mockOnAction} />,
      );

      expect(getByText('—')).toBeTruthy();
    });

    it('shows placeholder when value prop is omitted', async () => {
      const { getByText } = await render(<ActionField icon="copy-paste" />);

      expect(getByText('—')).toBeTruthy();
    });

    it('does not call onAction when value is null', async () => {
      const { getByText } = await render(
        <ActionField {...defaultProps} value={null} onAction={mockOnAction} />,
      );

      await fireEvent.press(getByText('—'));

      expect(mockOnAction).not.toHaveBeenCalled();
    });

    it('renders without onAction prop', async () => {
      const { getByText } = await render(<ActionField icon="copy-paste" value="Some value" />);

      expect(getByText('Some value')).toBeTruthy();
    });
  });

  describe('different values', () => {
    it('renders with card number format', async () => {
      const { getByText } = await render(
        <ActionField {...defaultProps} value="4111 1111 1111 1111" />,
      );

      expect(getByText('4111 1111 1111 1111')).toBeTruthy();
    });

    it('renders with date format', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} value="12/29" />);

      expect(getByText('12/29')).toBeTruthy();
    });

    it('renders with CVV format', async () => {
      const { getByText } = await render(<ActionField {...defaultProps} value="123" />);

      expect(getByText('123')).toBeTruthy();
    });

    it('renders with empty value', async () => {
      const { toJSON } = await render(<ActionField {...defaultProps} value="" />);

      expect(toJSON()).toBeTruthy();
    });
  });

  describe('screen reader', () => {
    it('reads the field as a button named by its value, saying what it does', async () => {
      const { getByLabelText, queryByLabelText } = await render(
        <ActionField
          {...defaultProps}
          label="Destination - Lightning"
          value="alice@blink.sv"
          valueTestID="send-review-destination"
          actionHint="Copy"
        />,
      );

      const field = getByLabelText('alice@blink.sv');
      expect(field.props.accessibilityRole).toBe('button');
      expect(field.props.accessibilityHint).toBe('Copy');
      expect(queryByLabelText('send-review-destination')).toBeNull();
    });

    it('reports an empty field as disabled, with no hint', async () => {
      const { getByRole } = await render(
        <ActionField {...defaultProps} value={null} actionHint="Copy" />,
      );

      const field = getByRole('button');
      expect(field.props.accessibilityState).toEqual({ disabled: true });
      expect(field.props.accessibilityHint).toBeUndefined();
    });
  });
});
