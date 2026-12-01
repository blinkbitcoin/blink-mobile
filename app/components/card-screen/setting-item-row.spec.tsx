import { SettingItemRow } from '@app/components/card-screen';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import type { TextStyle } from 'react-native';

const dangerTitleStyle: TextStyle = { color: '#DC2626' };
const smallFontStyle: TextStyle = { fontSize: 12 };

const renderWithTheme = async (component: React.ReactElement) => {
  return render(<ThemeProvider theme={theme}>{component}</ThemeProvider>);
};

describe('SettingItemRow', () => {
  const mockOnPress = jest.fn();

  const defaultProps = {
    title: 'Personal Details',
    onPress: mockOnPress,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('displays title correctly', async () => {
      const { getByText } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(getByText('Personal Details')).toBeTruthy();
    });

    it('displays subtitle when provided', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow {...defaultProps} subtitle="Update your personal information" />,
      );
      expect(getByText('Update your personal information')).toBeTruthy();
    });

    it('does not display subtitle when not provided', async () => {
      const { queryByText } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(queryByText('Update your personal information')).toBeNull();
    });

    it('renders without onPress as non-pressable', async () => {
      const { toJSON } = await renderWithTheme(<SettingItemRow title="Static Row" />);
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('with left icon', () => {
    it('renders with leftIcon prop', async () => {
      const { toJSON } = await renderWithTheme(
        <SettingItemRow {...defaultProps} leftIcon="user" />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('renders with leftIcon wallet prop', async () => {
      const { toJSON } = await renderWithTheme(
        <SettingItemRow {...defaultProps} leftIcon="wallet" />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('renders without left icon', async () => {
      const { toJSON } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('with right icon', () => {
    it('renders with default right icon', async () => {
      const { toJSON } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('renders without right icon when set to null', async () => {
      const { toJSON } = await renderWithTheme(
        <SettingItemRow {...defaultProps} rightIcon={null} />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('renders with custom right icon', async () => {
      const { toJSON } = await renderWithTheme(
        <SettingItemRow {...defaultProps} rightIcon="info" />,
      );
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('with subtitle (card style)', () => {
    it('renders with subtitle and title', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow
          title="Contact Support"
          subtitle="support@example.com"
          onPress={mockOnPress}
        />,
      );
      expect(getByText('Contact Support')).toBeTruthy();
      expect(getByText('support@example.com')).toBeTruthy();
    });

    it('renders with custom title and subtitle styles', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow
          title="Close Account"
          subtitle="This action cannot be undone"
          titleStyle={dangerTitleStyle}
          subtitleStyle={smallFontStyle}
          onPress={mockOnPress}
        />,
      );
      expect(getByText('Close Account')).toBeTruthy();
      expect(getByText('This action cannot be undone')).toBeTruthy();
    });
  });

  describe('interaction', () => {
    it('calls onPress when pressed', async () => {
      const { getByRole } = await renderWithTheme(<SettingItemRow {...defaultProps} />);

      const button = getByRole('button');
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress multiple times when pressed multiple times', async () => {
      const { getByRole } = await renderWithTheme(<SettingItemRow {...defaultProps} />);

      const button = getByRole('button');
      await fireEvent.press(button);
      await fireEvent.press(button);
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
    });

    it('handles pressIn event', async () => {
      const { getByRole } = await renderWithTheme(<SettingItemRow {...defaultProps} />);

      const button = getByRole('button');
      await fireEvent(button, 'pressIn');

      expect(mockOnPress).not.toHaveBeenCalled();
    });

    it('handles pressOut event', async () => {
      const { getByRole } = await renderWithTheme(<SettingItemRow {...defaultProps} />);

      const button = getByRole('button');
      await fireEvent(button, 'pressOut');

      expect(mockOnPress).not.toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('has correct accessibility role', async () => {
      const { getByRole } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(getByRole('button')).toBeTruthy();
    });

    it('has correct accessibility label without subtitle', async () => {
      const { getByLabelText } = await renderWithTheme(<SettingItemRow {...defaultProps} />);
      expect(getByLabelText('Personal Details')).toBeTruthy();
    });

    it('has correct accessibility label with subtitle', async () => {
      const { getByLabelText } = await renderWithTheme(
        <SettingItemRow
          title="Contact Support"
          subtitle="support@example.com"
          onPress={mockOnPress}
        />,
      );
      expect(getByLabelText('Contact Support, support@example.com')).toBeTruthy();
    });
  });

  describe('different content variations', () => {
    it('renders account information row', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow title="Personal Details" leftIcon="user" onPress={mockOnPress} />,
      );
      expect(getByText('Personal Details')).toBeTruthy();
    });

    it('renders card management row', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow
          title="Order Physical Card"
          leftIcon="physical-card"
          onPress={mockOnPress}
        />,
      );
      expect(getByText('Order Physical Card')).toBeTruthy();
    });

    it('renders danger zone row with custom styles', async () => {
      const { getByText } = await renderWithTheme(
        <SettingItemRow
          title="Close Card Account"
          subtitle="Permanently close your card"
          leftIcon="trash"
          titleStyle={dangerTitleStyle}
          onPress={mockOnPress}
        />,
      );
      expect(getByText('Close Card Account')).toBeTruthy();
      expect(getByText('Permanently close your card')).toBeTruthy();
    });
  });
});
