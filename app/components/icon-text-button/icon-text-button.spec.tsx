import { IconTextButton } from '@app/components/icon-text-button';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        error: '#FF0000',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => (_props: { textColor: string }) => ({
    container: {},
    label: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`}>
      <RNText>{name}</RNText>
      <RNText testID={`blink-icon-${name}-color`}>{color}</RNText>
    </View>
  ),
}));

describe('IconTextButton', () => {
  const mockOnPress = jest.fn();

  const defaultProps = {
    icon: 'map' as const,
    label: 'View on map',
    onPress: mockOnPress,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<IconTextButton {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the label text', async () => {
      const { getByText } = await render(<IconTextButton {...defaultProps} />);

      expect(getByText('View on map')).toBeTruthy();
    });

    it('renders the icon', async () => {
      const { getByTestId } = await render(<IconTextButton {...defaultProps} />);

      expect(getByTestId('blink-icon-map')).toBeTruthy();
    });

    it('renders with different icon', async () => {
      const { getByTestId } = await render(<IconTextButton {...defaultProps} icon="download" />);

      expect(getByTestId('blink-icon-download')).toBeTruthy();
    });

    it('renders with different label', async () => {
      const { getByText } = await render(
        <IconTextButton {...defaultProps} label="Download receipt" />,
      );

      expect(getByText('Download receipt')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onPress when pressed', async () => {
      const { getByText } = await render(<IconTextButton {...defaultProps} />);

      await fireEvent.press(getByText('View on map'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress multiple times when pressed multiple times', async () => {
      const { getByText } = await render(<IconTextButton {...defaultProps} />);

      const button = getByText('View on map');
      await fireEvent.press(button);
      await fireEvent.press(button);
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
    });

    it('calls updated callback when reference changes', async () => {
      const firstOnPress = jest.fn();
      const secondOnPress = jest.fn();

      const { getByText, rerender } = await render(
        <IconTextButton {...defaultProps} onPress={firstOnPress} />,
      );

      await fireEvent.press(getByText('View on map'));
      expect(firstOnPress).toHaveBeenCalledTimes(1);

      await rerender(<IconTextButton {...defaultProps} onPress={secondOnPress} />);

      await fireEvent.press(getByText('View on map'));
      expect(secondOnPress).toHaveBeenCalledTimes(1);
      expect(firstOnPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('custom colors', () => {
    it('renders with custom icon color', async () => {
      const { getByTestId } = await render(
        <IconTextButton {...defaultProps} iconColor="#FF0000" />,
      );

      expect(getByTestId('blink-icon-map-color').props.children).toBe('#FF0000');
    });

    it('renders with custom text color', async () => {
      const { getByText } = await render(<IconTextButton {...defaultProps} textColor="#FF0000" />);

      expect(getByText('View on map')).toBeTruthy();
    });

    it('renders with both custom icon and text colors', async () => {
      const { getByText, getByTestId } = await render(
        <IconTextButton {...defaultProps} iconColor="#FF0000" textColor="#FF0000" />,
      );

      expect(getByText('View on map')).toBeTruthy();
      expect(getByTestId('blink-icon-map-color').props.children).toBe('#FF0000');
    });

    it('uses default colors when not provided', async () => {
      const { getByTestId } = await render(<IconTextButton {...defaultProps} />);

      expect(getByTestId('blink-icon-map-color').props.children).toBe('#F7931A');
    });
  });

  describe('accessibility', () => {
    it('has correct accessibility role', async () => {
      const { getByRole } = await render(<IconTextButton {...defaultProps} />);

      expect(getByRole('button')).toBeTruthy();
    });

    it('has correct accessibility label', async () => {
      const { getByLabelText } = await render(<IconTextButton {...defaultProps} />);

      expect(getByLabelText('View on map')).toBeTruthy();
    });
  });

  describe('report issue button', () => {
    it('renders report issue button with error color', async () => {
      const { getByText, getByTestId } = await render(
        <IconTextButton
          icon="report-flag"
          label="Report issue"
          onPress={mockOnPress}
          iconColor="#FF0000"
          textColor="#FF0000"
        />,
      );

      expect(getByText('Report issue')).toBeTruthy();
      expect(getByTestId('blink-icon-report-flag')).toBeTruthy();
    });
  });
});
