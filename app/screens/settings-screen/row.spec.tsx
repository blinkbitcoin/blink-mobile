import theme from '@app/rne-theme/theme';
import { SettingsRow } from '@app/screens/settings-screen/row';
import { Skeleton, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: (props: Record<string, unknown>) =>
    jest.requireActual('react').createElement('GaloyIcon', props),
}));

type RowProps = React.ComponentProps<typeof SettingsRow>;

const renderRow = (overrides: Partial<RowProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <SettingsRow title="Language" action={jest.fn()} {...overrides} />
    </ThemeProvider>,
  );

const icons = () =>
  screen
    .UNSAFE_queryAllByType('GaloyIcon' as unknown as React.ComponentType)
    .map((icon) => icon.props.name);

/** The outer row container: the first host View whose style carries the 58px min height. */
const rowBackground = () => {
  const container = screen
    .UNSAFE_getAllByType(View)
    .find((node) => StyleSheet.flatten(node.props.style)?.minHeight === 58);
  return StyleSheet.flatten(container?.props.style)?.backgroundColor;
};

describe('SettingsRow', () => {
  it('shows a pulsing skeleton instead of the row while loading', () => {
    renderRow({ loading: true });

    expect(screen.UNSAFE_getByType(Skeleton as React.ComponentType).props.animation).toBe('pulse');
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('shows a spinner instead of the row while busy', () => {
    renderRow({ spinner: true });

    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('renders the title, the right caret and no subtitle by default', () => {
    renderRow();

    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByTestId('Language')).toBeTruthy();
    expect(screen.getByTestId('Language-right')).toBeTruthy();
    expect(icons()).toEqual(['caret-right']);
  });

  it('points the default caret down when expanded', () => {
    renderRow({ expanded: true });

    expect(icons()).toEqual(['caret-down']);
  });

  it('uses the p3 subtitle style normally and p4 when asked for a shorter one', () => {
    renderRow({ subtitle: 'English' });
    expect(screen.getByText('English').props.type).toBe('p3');

    renderRow({ subtitle: 'Short', subtitleShorter: true });
    expect(screen.getByText('Short').props.type).toBe('p4');
  });

  it('draws a named left icon and a named right icon', () => {
    renderRow({ leftGaloyIcon: 'globe', rightIcon: 'copy-paste' });

    expect(icons()).toEqual(['globe', 'copy-paste']);
  });

  it('renders element icons as given on both sides', () => {
    renderRow({
      leftGaloyIcon: <Text>left-element</Text>,
      rightIcon: <Text>right-element</Text>,
    });

    expect(screen.getByText('left-element')).toBeTruthy();
    expect(screen.getByText('right-element')).toBeTruthy();
    expect(icons()).toEqual([]);
  });

  it('draws no right icon when it is explicitly null', () => {
    renderRow({ rightIcon: null });

    expect(icons()).toEqual([]);
  });

  it('renders the extra component beside the title', () => {
    renderRow({ extraComponentBesideTitle: <Text>NEW</Text> });

    expect(screen.getByText('NEW')).toBeTruthy();
  });

  it('runs the action on press and highlights the row while pressed', () => {
    const action = jest.fn();
    renderRow({ action });

    expect(rowBackground()).toBeUndefined();
    fireEvent(screen.getByTestId('Language'), 'pressIn');
    expect(rowBackground()).toBe(theme.lightColors?.grey4);
    fireEvent(screen.getByTestId('Language'), 'pressOut');
    expect(rowBackground()).toBeUndefined();

    fireEvent.press(screen.getByTestId('Language'));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('uses the row action for the right icon unless one is given', () => {
    const action = jest.fn();
    renderRow({ action });
    fireEvent.press(screen.getByTestId('Language-right'));
    expect(action).toHaveBeenCalledTimes(1);

    const rightIconAction = jest.fn();
    const otherAction = jest.fn();
    renderRow({ title: 'Theme', action: otherAction, rightIconAction });
    fireEvent.press(screen.getByTestId('Theme-right'));
    expect(rightIconAction).toHaveBeenCalledTimes(1);
    expect(otherAction).not.toHaveBeenCalled();
  });

  it('neither highlights nor responds when it has no action', () => {
    renderRow({ action: null });

    fireEvent(screen.getByTestId('Language'), 'pressIn');
    expect(rowBackground()).toBeUndefined();
    fireEvent(screen.getByTestId('Language'), 'pressOut');

    expect(screen.getByTestId('Language').props.onPress).toBeUndefined();
    expect(screen.getByTestId('Language-right').props.onPress).toBeUndefined();
  });
});
