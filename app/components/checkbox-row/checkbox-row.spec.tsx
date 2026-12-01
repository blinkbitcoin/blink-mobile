import { CheckboxRow } from '@app/components/checkbox-row';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        white: '#FFFFFF',
        primary: '#0066FF',
        grey3: '#CCCCCC',
        black: '#000000',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    checkbox: {},
    checkboxChecked: {},
    label: {},
    centered: { alignSelf: 'center' },
    labelCentered: { flex: 0 },
  }),
}));

describe('CheckboxRow', () => {
  const defaultProps = {
    label: 'I agree to the terms and conditions',
    isChecked: false,
    onPress: jest.fn(),
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<CheckboxRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays label', async () => {
      const { getByText } = await render(<CheckboxRow {...defaultProps} />);

      expect(getByText('I agree to the terms and conditions')).toBeTruthy();
    });

    it('has accessibility role checkbox', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      expect(getByRole('checkbox')).toBeTruthy();
    });

    it('has correct accessibility state when unchecked', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} isChecked={false} />);

      const checkbox = getByRole('checkbox');
      expect(checkbox.props.accessibilityState).toEqual({ checked: false });
    });

    it('has correct accessibility state when checked', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} isChecked={true} />);

      const checkbox = getByRole('checkbox');
      expect(checkbox.props.accessibilityState).toEqual({ checked: true });
    });
  });

  describe('interactions', () => {
    it('calls onPress when pressed', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      await fireEvent.press(getByRole('checkbox'));

      expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress on each press', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      await fireEvent.press(getByRole('checkbox'));
      await fireEvent.press(getByRole('checkbox'));

      expect(defaultProps.onPress).toHaveBeenCalledTimes(2);
    });
  });

  describe('centered prop', () => {
    it('applies centered styles when centered is true', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} centered />);

      const checkbox = getByRole('checkbox');
      const containerStyles = checkbox.props.style;
      expect(containerStyles).toEqual(
        expect.arrayContaining([expect.objectContaining({ alignSelf: 'center' })]),
      );
    });

    it('does not apply centered styles by default', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      const checkbox = getByRole('checkbox');
      const containerStyles = checkbox.props.style;
      expect(containerStyles).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ alignSelf: 'center' })]),
      );
    });
  });

  describe('edge cases', () => {
    it('renders with long label text', async () => {
      const longLabel =
        'This is a very long label text that should still render correctly even when it spans multiple lines in the component layout';

      const { getByText } = await render(<CheckboxRow {...defaultProps} label={longLabel} />);

      expect(getByText(longLabel)).toBeTruthy();
    });
  });
});
