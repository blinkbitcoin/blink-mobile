import { OptionRow } from '@app/components/card-screen/option-row';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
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
      <Text>{name}</Text>
    </View>
  ),
}));

describe('OptionRow', () => {
  const defaultProps = {
    icon: 'bank' as const,
    iconColor: '#FF0000',
    title: 'Standard Delivery',
    subtitle: '5-7 business days',
    value: '$5.00',
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<OptionRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the title', async () => {
      const { getByText } = await render(<OptionRow {...defaultProps} />);

      expect(getByText('Standard Delivery')).toBeTruthy();
    });

    it('displays the subtitle', async () => {
      const { getByText } = await render(<OptionRow {...defaultProps} />);

      expect(getByText('5-7 business days')).toBeTruthy();
    });

    it('displays the value', async () => {
      const { getByText } = await render(<OptionRow {...defaultProps} />);

      expect(getByText('$5.00')).toBeTruthy();
    });

    it('displays the icon', async () => {
      const { getByTestId } = await render(<OptionRow {...defaultProps} />);

      expect(getByTestId('blink-icon-bank')).toBeTruthy();
    });
  });

  describe('props', () => {
    it('renders without value', async () => {
      const { queryByText, getByText } = await render(
        <OptionRow {...defaultProps} value={undefined} />,
      );

      expect(getByText('Standard Delivery')).toBeTruthy();
      expect(queryByText('$5.00')).toBeNull();
    });

    it('renders with highlighted', async () => {
      const { toJSON } = await render(<OptionRow {...defaultProps} highlighted={true} />);

      expect(toJSON()).toBeTruthy();
    });

    it('renders with children', async () => {
      const { getByText } = await render(
        <OptionRow {...defaultProps}>
          <Text>Child Element</Text>
        </OptionRow>,
      );

      expect(getByText('Child Element')).toBeTruthy();
    });

    it('applies custom valueColor', async () => {
      const { getByText } = await render(<OptionRow {...defaultProps} valueColor="#00FF00" />);

      const valueElement = getByText('$5.00');
      const flatStyle = Array.isArray(valueElement.props.style)
        ? Object.assign({}, ...valueElement.props.style)
        : valueElement.props.style;

      expect(flatStyle.color).toBe('#00FF00');
    });
  });

  describe('disabled', () => {
    it('greys out its title, subtitle and icon', async () => {
      const { getByText, getByTestId } = await render(<OptionRow {...defaultProps} isDisabled />);

      expect(StyleSheet.flatten(getByText('Standard Delivery').props.style).color).toBe('#AEAEB8');
      expect(StyleSheet.flatten(getByText('5-7 business days').props.style).color).toBe('#AEAEB8');
      expect(getByTestId('blink-icon-bank').props.accessibilityHint).toBe('#AEAEB8');
    });

    it('keeps its own colors when enabled', async () => {
      const { getByText, getByTestId } = await render(<OptionRow {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Standard Delivery').props.style).color).toBeUndefined();
      expect(getByTestId('blink-icon-bank').props.accessibilityHint).toBe('#FF0000');
    });
  });
});
