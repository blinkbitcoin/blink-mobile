import { MultiLineField } from '@app/components/card-screen/multi-line-field';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        textMuted: '#666666',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    textContainer: {},
    text: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={color}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

describe('MultiLineField', () => {
  const defaultProps = {
    lines: ['Satoshi Nakamoto', '123 Main Street', 'New York, NY 10001'],
  };

  const mockOnPress = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<MultiLineField {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays all lines', async () => {
      const { getByText } = await render(<MultiLineField {...defaultProps} />);

      expect(getByText('Satoshi Nakamoto')).toBeTruthy();
      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByText('New York, NY 10001')).toBeTruthy();
    });

    it('renders single line', async () => {
      const { getByText } = await render(<MultiLineField lines={['Single line']} />);

      expect(getByText('Single line')).toBeTruthy();
    });

    it('renders multiple lines in order', async () => {
      const { getAllByText } = await render(<MultiLineField {...defaultProps} />);

      const textElements = getAllByText(/./i);
      expect(textElements.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('left icon', () => {
    it('renders without left icon by default', async () => {
      const { queryByTestId } = await render(<MultiLineField {...defaultProps} />);

      expect(queryByTestId('blink-icon-map-pin')).toBeNull();
    });

    it('renders with left icon when provided', async () => {
      const { getByTestId } = await render(<MultiLineField {...defaultProps} leftIcon="map-pin" />);

      expect(getByTestId('blink-icon-map-pin')).toBeTruthy();
    });

    it('renders with different left icon', async () => {
      const { getByTestId } = await render(<MultiLineField {...defaultProps} leftIcon="info" />);

      expect(getByTestId('blink-icon-info')).toBeTruthy();
    });
  });

  describe('right icon', () => {
    it('renders without right icon by default', async () => {
      const { queryByTestId } = await render(<MultiLineField {...defaultProps} />);

      expect(queryByTestId('blink-icon-pencil')).toBeNull();
    });

    it('renders with right icon when provided', async () => {
      const { getByTestId } = await render(<MultiLineField {...defaultProps} rightIcon="pencil" />);

      expect(getByTestId('blink-icon-pencil')).toBeTruthy();
    });

    it('renders with different right icon', async () => {
      const { getByTestId } = await render(
        <MultiLineField {...defaultProps} rightIcon="caret-right" />,
      );

      expect(getByTestId('blink-icon-caret-right')).toBeTruthy();
    });

    it('renders with primary color for right icon', async () => {
      const { getByTestId } = await render(<MultiLineField {...defaultProps} rightIcon="pencil" />);

      const icon = getByTestId('blink-icon-pencil');
      expect(icon.props.accessibilityHint).toBe('#F7931A');
    });
  });

  describe('both icons', () => {
    it('renders with both left and right icons', async () => {
      const { getByTestId } = await render(
        <MultiLineField {...defaultProps} leftIcon="map-pin" rightIcon="pencil" />,
      );

      expect(getByTestId('blink-icon-map-pin')).toBeTruthy();
      expect(getByTestId('blink-icon-pencil')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('does not call onPress when not provided', async () => {
      const { getByText } = await render(<MultiLineField {...defaultProps} />);

      await fireEvent.press(getByText('Satoshi Nakamoto'));

      expect(mockOnPress).not.toHaveBeenCalled();
    });

    it('calls onPress when pressed and handler is provided', async () => {
      const { getByRole } = await render(
        <MultiLineField {...defaultProps} onPress={mockOnPress} />,
      );

      await fireEvent.press(getByRole('button'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress multiple times when pressed multiple times', async () => {
      const { getByRole } = await render(
        <MultiLineField {...defaultProps} onPress={mockOnPress} />,
      );

      const button = getByRole('button');
      await fireEvent.press(button);
      await fireEvent.press(button);
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
    });

    it('calls updated callback when reference changes', async () => {
      const firstOnPress = jest.fn();
      const secondOnPress = jest.fn();

      const { getByRole, rerender } = await render(
        <MultiLineField {...defaultProps} onPress={firstOnPress} />,
      );

      await fireEvent.press(getByRole('button'));
      expect(firstOnPress).toHaveBeenCalledTimes(1);

      await rerender(<MultiLineField {...defaultProps} onPress={secondOnPress} />);

      await fireEvent.press(getByRole('button'));
      expect(secondOnPress).toHaveBeenCalledTimes(1);
      expect(firstOnPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('accessibility', () => {
    it('has button role when pressable', async () => {
      const { getByRole } = await render(
        <MultiLineField {...defaultProps} onPress={mockOnPress} />,
      );

      expect(getByRole('button')).toBeTruthy();
    });

    it('has accessibility label with joined lines when pressable', async () => {
      const { getByLabelText } = await render(
        <MultiLineField {...defaultProps} onPress={mockOnPress} />,
      );

      expect(getByLabelText('Satoshi Nakamoto, 123 Main Street, New York, NY 10001')).toBeTruthy();
    });
  });

  describe('address content', () => {
    it('renders full address', async () => {
      const address = [
        'Satoshi Nakamoto',
        '123 Main Street',
        'Apt 4B',
        'New York, NY 10001',
        'United States',
      ];

      const { getByText } = await render(<MultiLineField lines={address} />);

      expect(getByText('Satoshi Nakamoto')).toBeTruthy();
      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByText('Apt 4B')).toBeTruthy();
      expect(getByText('New York, NY 10001')).toBeTruthy();
      expect(getByText('United States')).toBeTruthy();
    });

    it('renders registered address with icon', async () => {
      const address = ['123 Main Street', 'New York, NY 10001'];

      const { getByText, getByTestId } = await render(
        <MultiLineField lines={address} leftIcon="map-pin" />,
      );

      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByTestId('blink-icon-map-pin')).toBeTruthy();
    });

    it('renders editable shipping address', async () => {
      const address = ['456 Oak Street', 'Los Angeles, CA 90001'];

      const { getByText, getByTestId, getByRole } = await render(
        <MultiLineField
          lines={address}
          leftIcon="map-pin"
          rightIcon="pencil"
          onPress={mockOnPress}
        />,
      );

      expect(getByText('456 Oak Street')).toBeTruthy();
      expect(getByTestId('blink-icon-map-pin')).toBeTruthy();
      expect(getByTestId('blink-icon-pencil')).toBeTruthy();
      expect(getByRole('button')).toBeTruthy();
    });
  });

  describe('rerender', () => {
    it('updates lines when prop changes', async () => {
      const { getByText, queryByText, rerender } = await render(
        <MultiLineField lines={['Line 1', 'Line 2']} />,
      );

      expect(getByText('Line 1')).toBeTruthy();
      expect(getByText('Line 2')).toBeTruthy();

      await rerender(<MultiLineField lines={['New Line 1', 'New Line 2']} />);

      expect(getByText('New Line 1')).toBeTruthy();
      expect(getByText('New Line 2')).toBeTruthy();
      expect(queryByText('Line 1')).toBeNull();
    });

    it('updates icons when props change', async () => {
      const { getByTestId, queryByTestId, rerender } = await render(
        <MultiLineField {...defaultProps} leftIcon="map-pin" />,
      );

      expect(getByTestId('blink-icon-map-pin')).toBeTruthy();
      expect(queryByTestId('blink-icon-pencil')).toBeNull();

      await rerender(<MultiLineField {...defaultProps} rightIcon="pencil" />);

      expect(queryByTestId('blink-icon-map-pin')).toBeNull();
      expect(getByTestId('blink-icon-pencil')).toBeTruthy();
    });
  });
});
