import theme from '@app/rne-theme/theme';
import { SettingsGroup } from '@app/screens/settings-screen/group';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const RowA: React.FC = () => <Text>Row A</Text>;
const RowB: React.FC = () => <Text>Row B</Text>;
const NullRow: React.FC = () => null;

const renderGroup = async (props: Partial<React.ComponentProps<typeof SettingsGroup>> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <SettingsGroup name="Group" items={[RowA, RowB]} {...props} />
    </ThemeProvider>,
  );

describe('SettingsGroup', () => {
  it('renders the name and every non-null item', async () => {
    const { getByText } = await renderGroup();

    expect(getByText('Group')).toBeTruthy();
    expect(getByText('Row A')).toBeTruthy();
    expect(getByText('Row B')).toBeTruthy();
  });

  it('renders nothing when every item resolves to null', async () => {
    const { toJSON } = await render(
      <ThemeProvider theme={theme}>
        <SettingsGroup name="Group" items={[NullRow]} />
      </ThemeProvider>,
    );

    expect(toJSON()).toBeNull();
  });

  it('keeps items interactive when not disabled', async () => {
    const onDisabledPress = jest.fn();

    const { getByText } = await renderGroup({ onDisabledPress });

    await fireEvent.press(getByText('Row A'));

    expect(onDisabledPress).not.toHaveBeenCalled();
  });

  it('routes every tap to onDisabledPress when disabled', async () => {
    const onDisabledPress = jest.fn();

    const { getByLabelText } = await renderGroup({ disabled: true, onDisabledPress });

    /** The gated rows leave the accessibility tree; the gate stands in by name. */
    await fireEvent.press(getByLabelText('Group'));

    expect(onDisabledPress).toHaveBeenCalledTimes(1);
  });

  it('gives a screen reader its name once while disabled, on what a tap explains', async () => {
    const { queryByText, getByLabelText } = await renderGroup({ disabled: true });

    expect(queryByText('Group')).toBeNull();
    expect(queryByText('Group', { includeHiddenElements: true })).toBeTruthy();
    expect(getByLabelText('Group').props.accessibilityRole).toBe('button');
  });

  it('hides its rows from screen readers while the group is disabled', async () => {
    const { queryByText } = await renderGroup({ disabled: true, onDisabledPress: jest.fn() });

    expect(queryByText('Row A')).toBeNull();
    expect(queryByText('Row A', { includeHiddenElements: true })).toBeTruthy();
  });
});
