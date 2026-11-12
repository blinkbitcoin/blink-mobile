import theme from '@app/rne-theme/theme';
import { SettingsRow } from '@app/screens/settings-screen/row';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) =>
    jest.requireActual('react').createElement('BlinkIcon', props),
}));

// Skeleton stands in as a host element carrying the props the row hands it
jest.mock('@rn-vui/themed', () => {
  const actual = jest.requireActual('@rn-vui/themed');
  return {
    ...actual,
    Skeleton: (props: Record<string, unknown>) =>
      jest.requireActual('react').createElement('Skeleton', props),
  };
});

type PressableProps = { testID?: string; onPress?: () => void };

/** Records the props the row hands each Pressable while still rendering the real one. */
const mockPressableProps = jest.fn<void, [PressableProps]>();
jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const actual = jest.requireActual('react-native/Libraries/Components/Pressable/Pressable');
  return {
    __esModule: true,
    default: (props: PressableProps) => {
      mockPressableProps(props);
      return jest.requireActual('react').createElement(actual.default, props);
    },
  };
});

/** The props the Pressable with this testID was last rendered with. */
const pressableProps = (testID: string): PressableProps => {
  const calls = mockPressableProps.mock.calls.filter(([props]) => props.testID === testID);
  const last = calls.at(-1);
  if (!last) throw new Error(`no Pressable with testID ${testID}`);
  return last[0];
};

const hostsOfType = (type: string) => screen.container.queryAll((node) => node.type === type);

type RowProps = React.ComponentProps<typeof SettingsRow>;

const renderRow = async (overrides: Partial<RowProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <SettingsRow title="Language" action={jest.fn()} {...overrides} />
    </ThemeProvider>,
  );

const icons = () => hostsOfType('BlinkIcon').map((icon) => icon.props.name);

/** The outer row container: the first host View whose style carries the 58px min height. */
const rowBackground = () => {
  const container = hostsOfType('View').find(
    (node) => StyleSheet.flatten(node.props.style)?.minHeight === 58,
  );
  return StyleSheet.flatten(container?.props.style)?.backgroundColor;
};

describe('SettingsRow', () => {
  beforeEach(() => {
    mockPressableProps.mockClear();
  });

  it('shows a pulsing skeleton instead of the row while loading', async () => {
    await renderRow({ loading: true });

    const skeletons = hostsOfType('Skeleton');
    expect(skeletons).toHaveLength(1);
    expect(skeletons[0].props.animation).toBe('pulse');
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('shows a spinner instead of the row while busy', async () => {
    await renderRow({ spinner: true });

    // The jest preset mocks ActivityIndicator as an "ActivityIndicator" host element
    expect(hostsOfType('ActivityIndicator')).toHaveLength(1);
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('renders the title, the right caret and no subtitle by default', async () => {
    await renderRow();

    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByTestId('Language')).toBeTruthy();
    expect(screen.getByTestId('Language-right')).toBeTruthy();
    expect(icons()).toEqual(['caret-right']);
  });

  it('points the default caret down when expanded', async () => {
    await renderRow({ expanded: true });

    expect(icons()).toEqual(['caret-down']);
  });

  it('uses the p3 subtitle style normally and p4 when asked for a shorter one', async () => {
    await renderRow({ subtitle: 'English' });
    expect(screen.getByText('English').props.type).toBe('p3');

    await renderRow({ subtitle: 'Short', subtitleShorter: true });
    expect(screen.getByText('Short').props.type).toBe('p4');
  });

  it('draws a named left icon and a named right icon', async () => {
    await renderRow({ leftBlinkIcon: 'globe', rightIcon: 'copy-paste' });

    expect(icons()).toEqual(['globe', 'copy-paste']);
  });

  it('renders element icons as given on both sides', async () => {
    await renderRow({
      leftBlinkIcon: <Text>left-element</Text>,
      rightIcon: <Text>right-element</Text>,
    });

    expect(screen.getByText('left-element')).toBeTruthy();
    expect(screen.getByText('right-element')).toBeTruthy();
    expect(icons()).toEqual([]);
  });

  it('draws no right icon when it is explicitly null', async () => {
    await renderRow({ rightIcon: null });

    expect(icons()).toEqual([]);
  });

  it('renders the extra component beside the title', async () => {
    await renderRow({ extraComponentBesideTitle: <Text>NEW</Text> });

    expect(screen.getByText('NEW')).toBeTruthy();
  });

  it('runs the action on press and highlights the row while pressed', async () => {
    const action = jest.fn();
    await renderRow({ action });

    expect(rowBackground()).toBeUndefined();
    await fireEvent(screen.getByTestId('Language'), 'pressIn');
    expect(rowBackground()).toBe(theme.lightColors?.neutral);
    await fireEvent(screen.getByTestId('Language'), 'pressOut');
    expect(rowBackground()).toBeUndefined();

    await fireEvent.press(screen.getByTestId('Language'));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('uses the row action for the right icon unless one is given', async () => {
    const action = jest.fn();
    await renderRow({ action });
    await fireEvent.press(screen.getByTestId('Language-right'));
    expect(action).toHaveBeenCalledTimes(1);

    const rightIconAction = jest.fn();
    const otherAction = jest.fn();
    await renderRow({ title: 'Theme', action: otherAction, rightIconAction });
    await fireEvent.press(screen.getByTestId('Theme-right'));
    expect(rightIconAction).toHaveBeenCalledTimes(1);
    expect(otherAction).not.toHaveBeenCalled();
  });

  it('neither highlights nor responds when it has no action', async () => {
    await renderRow({ action: null });

    await fireEvent(screen.getByTestId('Language'), 'pressIn');
    expect(rowBackground()).toBeUndefined();
    await fireEvent(screen.getByTestId('Language'), 'pressOut');

    expect(pressableProps('Language').onPress).toBeUndefined();
    expect(pressableProps('Language-right').onPress).toBeUndefined();
  });
});
