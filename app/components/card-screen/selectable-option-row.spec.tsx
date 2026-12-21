import { SelectableOptionRow } from '@app/components/card-screen/selectable-option-row';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        textOnBackground: '#000000',
        accent: '#3B82F6',
        textMuted: '#666666',
        textDisabled: '#AEAEB8',
        neutral: '#E0E0E0',
        transparent: 'transparent',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    textContainer: {},
    title: {},
    subtitle: {},
    value: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={color}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

describe('SelectableOptionRow', () => {
  const defaultProps = {
    icon: 'bank' as const,
    iconColor: '#FF0000',
    title: 'Standard Delivery',
    subtitle: '5-7 business days',
    value: '$5.00',
    isSelected: false,
    onPress: jest.fn(),
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the title', async () => {
      const { getByText } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(getByText('Standard Delivery')).toBeTruthy();
    });

    it('displays the subtitle', async () => {
      const { getByText } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(getByText('5-7 business days')).toBeTruthy();
    });

    it('displays the value', async () => {
      const { getByText } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(getByText('$5.00')).toBeTruthy();
    });

    it('displays the icon', async () => {
      const { getByTestId } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(getByTestId('blink-icon-bank')).toBeTruthy();
    });

    it('has accessibility role radio', async () => {
      const { getByRole } = await render(<SelectableOptionRow {...defaultProps} />);

      expect(getByRole('radio')).toBeTruthy();
    });
  });

  describe('props', () => {
    it('renders selected state', async () => {
      const { getByRole } = await render(
        <SelectableOptionRow {...defaultProps} isSelected={true} />,
      );

      const radio = getByRole('radio');
      expect(radio.props.accessibilityState).toEqual({ selected: true });
    });

    it('renders unselected state', async () => {
      const { getByRole } = await render(
        <SelectableOptionRow {...defaultProps} isSelected={false} />,
      );

      const radio = getByRole('radio');
      expect(radio.props.accessibilityState).toEqual({ selected: false });
    });

    it('renders without value', async () => {
      const { queryByText, getByText } = await render(
        <SelectableOptionRow {...defaultProps} value={undefined} />,
      );

      expect(getByText('Standard Delivery')).toBeTruthy();
      expect(queryByText('$5.00')).toBeNull();
    });

    it('applies custom valueColor', async () => {
      const { getByText } = await render(
        <SelectableOptionRow {...defaultProps} valueColor="#00FF00" />,
      );

      const valueElement = getByText('$5.00');
      const flatStyle = Array.isArray(valueElement.props.style)
        ? Object.assign({}, ...valueElement.props.style)
        : valueElement.props.style;

      expect(flatStyle.color).toBe('#00FF00');
    });
  });

  describe('interactions', () => {
    it('calls onPress when pressed', async () => {
      const onPress = jest.fn();
      const { getByRole } = await render(
        <SelectableOptionRow {...defaultProps} onPress={onPress} />,
      );

      await fireEvent.press(getByRole('radio'));

      expect(onPress).toHaveBeenCalledTimes(1);
    });
  });

  /** An option shown but not offered, like snail mail for a replacement card. */
  describe('disabled', () => {
    it('cannot be chosen', async () => {
      const onPress = jest.fn();
      const { getByRole } = await render(
        <SelectableOptionRow {...defaultProps} onPress={onPress} isDisabled />,
      );

      await fireEvent.press(getByRole('radio'));

      expect(onPress).not.toHaveBeenCalled();
    });

    it('tells screen readers it is unavailable', async () => {
      const { getByRole } = await render(<SelectableOptionRow {...defaultProps} isDisabled />);

      expect(getByRole('radio').props.accessibilityState).toEqual({
        selected: false,
        disabled: true,
      });
    });

    it('greys out its caret', async () => {
      const { getByTestId } = await render(<SelectableOptionRow {...defaultProps} isDisabled />);

      expect(getByTestId('blink-icon-caret-right').props.accessibilityHint).toBe('#AEAEB8');
    });
  });
});
