import { SettingsCard } from '@app/screens/settings-screen/settings-card';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors: Record<string, string> = {
    grey2: '#999',
    grey5: '#f5f5f5',
    black: '#000',
    primary: '#007',
    error: '#f00',
    transparent: 'transparent',
  };
  return {
    makeStyles:
      (
        fn: (
          theme: { colors: Record<string, string> },
          params: Record<string, string | undefined>,
        ) => Record<string, object>,
      ) =>
      (params: Record<string, string | undefined> = {}) =>
        fn({ colors }, params),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors } }),
  };
});

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: (props: { name: string; color: string }) => React.createElement('GaloyIcon', props),
}));

const iconColors = (root: ReturnType<typeof render>) =>
  root
    .UNSAFE_queryAllByType('GaloyIcon' as unknown as React.ComponentType)
    .map((node) => [node.props.name, node.props.color]);

const flatStyle = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}) as Record<string, unknown>;

/** The card is the only host node carrying the 12px rounded container style. */
const cardStyle = (root: ReturnType<typeof render>) => {
  const card = root
    .UNSAFE_queryAllByType(View)
    .find((node) => flatStyle(node.props.style).borderRadius === 12);
  return flatStyle(card?.props.style);
};

describe('SettingsCard', () => {
  const defaultProps = {
    title: 'Backup',
    description: 'Secure your wallet',
    onPress: jest.fn(),
  };

  it('renders title and description', () => {
    const { getByText } = render(<SettingsCard {...defaultProps} />);

    expect(getByText('Backup')).toBeTruthy();
    expect(getByText('Secure your wallet')).toBeTruthy();
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByText } = render(<SettingsCard {...defaultProps} onPress={onPress} />);

    fireEvent.press(getByText('Backup'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders with custom border color', () => {
    const { getByText } = render(<SettingsCard {...defaultProps} borderColor="error" />);

    expect(getByText('Backup')).toBeTruthy();
  });

  it('renders with icon', () => {
    const { getByText } = render(<SettingsCard {...defaultProps} icon="warning" />);

    expect(getByText('Backup')).toBeTruthy();
  });

  it('draws no border by default and a 1px themed border when a color is given', () => {
    const plain = render(<SettingsCard {...defaultProps} />);
    expect(cardStyle(plain)).toEqual(
      expect.objectContaining({ borderWidth: 0, borderColor: 'transparent' }),
    );

    const bordered = render(<SettingsCard {...defaultProps} borderColor="error" />);
    expect(cardStyle(bordered)).toEqual(
      expect.objectContaining({ borderWidth: 1, borderColor: '#f00' }),
    );
  });

  it('shows only the caret when no icon is given', () => {
    const root = render(<SettingsCard {...defaultProps} />);

    expect(iconColors(root)).toEqual([['caret-right', '#007']]);
  });

  it('colors the leading icon grey2 by default and with the given theme color otherwise', () => {
    const greyRoot = render(<SettingsCard {...defaultProps} icon="warning" />);
    expect(iconColors(greyRoot)).toEqual([
      ['warning', '#999'],
      ['caret-right', '#007'],
    ]);

    const tinted = render(<SettingsCard {...defaultProps} icon="warning" iconColor="error" />);
    expect(iconColors(tinted)[0]).toEqual(['warning', '#f00']);
  });

  it('keeps the default title color unless a title color is given', () => {
    const plain = render(<SettingsCard {...defaultProps} />);
    expect(flatStyle(plain.getByText('Backup').props.style).color).toBe('#000');

    const tinted = render(<SettingsCard {...defaultProps} titleColor="primary" />);
    expect(flatStyle(tinted.getByText('Backup').props.style).color).toBe('#007');
  });
});
