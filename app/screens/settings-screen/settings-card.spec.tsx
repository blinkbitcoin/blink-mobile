import { SettingsCard } from '@app/screens/settings-screen/settings-card';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors: Record<string, string> = {
    textMuted: '#999',
    surfaceInteractive: '#f5f5f5',
    textOnBackground: '#000',
    accent: '#007',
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

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; color: string }) => React.createElement('BlinkIcon', props),
}));

const iconColors = (root: Awaited<ReturnType<typeof render>>) =>
  root.container
    .queryAll((node) => node.type === 'BlinkIcon')
    .map((node) => [node.props.name, node.props.color]);

const flatStyle = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}) as Record<string, unknown>;

/** The card is the only host node carrying the 12px rounded container style. */
const cardStyle = (root: Awaited<ReturnType<typeof render>>) => {
  const card = root.container
    .queryAll((node) => node.type === 'View')
    .find((node) => flatStyle(node.props.style).borderRadius === 12);
  return flatStyle(card?.props.style);
};

describe('SettingsCard', () => {
  const defaultProps = {
    title: 'Backup',
    description: 'Secure your wallet',
    onPress: jest.fn(),
  };

  it('renders title and description', async () => {
    const { getByText } = await render(<SettingsCard {...defaultProps} />);

    expect(getByText('Backup')).toBeTruthy();
    expect(getByText('Secure your wallet')).toBeTruthy();
  });

  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();
    const { getByText } = await render(<SettingsCard {...defaultProps} onPress={onPress} />);

    await fireEvent.press(getByText('Backup'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders with custom border color', async () => {
    const { getByText } = await render(<SettingsCard {...defaultProps} borderColor="error" />);

    expect(getByText('Backup')).toBeTruthy();
  });

  it('renders with icon', async () => {
    const { getByText } = await render(<SettingsCard {...defaultProps} icon="warning" />);

    expect(getByText('Backup')).toBeTruthy();
  });

  it('draws no border by default and a 1px themed border when a color is given', async () => {
    const plain = await render(<SettingsCard {...defaultProps} />);
    expect(cardStyle(plain)).toEqual(
      expect.objectContaining({ borderWidth: 0, borderColor: 'transparent' }),
    );

    const bordered = await render(<SettingsCard {...defaultProps} borderColor="error" />);
    expect(cardStyle(bordered)).toEqual(
      expect.objectContaining({ borderWidth: 1, borderColor: '#f00' }),
    );
  });

  it('shows only the caret when no icon is given', async () => {
    const root = await render(<SettingsCard {...defaultProps} />);

    expect(iconColors(root)).toEqual([['caret-right', '#007']]);
  });

  it('colors the leading icon grey2 by default and with the given theme color otherwise', async () => {
    const greyRoot = await render(<SettingsCard {...defaultProps} icon="warning" />);
    expect(iconColors(greyRoot)).toEqual([
      ['warning', '#999'],
      ['caret-right', '#007'],
    ]);

    const tinted = await render(
      <SettingsCard {...defaultProps} icon="warning" iconColor="error" />,
    );
    expect(iconColors(tinted)[0]).toEqual(['warning', '#f00']);
  });

  it('keeps the default title color unless a title color is given', async () => {
    const plain = await render(<SettingsCard {...defaultProps} />);
    expect(flatStyle(plain.getByText('Backup').props.style).color).toBe('#000');

    const tinted = await render(<SettingsCard {...defaultProps} titleColor="accent" />);
    expect(flatStyle(tinted.getByText('Backup').props.style).color).toBe('#007');
  });
});
