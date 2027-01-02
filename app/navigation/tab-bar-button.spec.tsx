import { renderTabBarButton } from '@app/navigation/tab-bar-button';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Pressable, Text } from 'react-native';

const onPress = jest.fn();

// What BottomTabItem hands every tab, feedback props included.
const navigatorProps = {
  testID: 'Map',
  'aria-label': 'Map',
  'aria-selected': true,
  role: 'tab',
  android_ripple: { borderless: true },
  pressColor: 'rgba(0, 0, 0, .32)',
  pressOpacity: 1,
  onPress,
  children: <Text>Map</Text>,
} as const;

const renderButton = async () => render(renderTabBarButton(navigatorProps) as React.ReactElement);

// Checked as returned: the test setup wraps Pressable, so a type query can't find it.
const pressable = () =>
  renderTabBarButton(navigatorProps) as React.ReactElement<Record<string, unknown>>;

describe('renderTabBarButton', () => {
  beforeEach(() => onPress.mockClear());

  it("is a plain Pressable, not the navigator's PlatformPressable", () => {
    expect(pressable().type).toBe(Pressable);
  });

  it('draws no ripple on Android', () => {
    expect(pressable().props.android_ripple).toBeUndefined();
  });

  it("passes none of the navigator's press feedback through", () => {
    expect(pressable().props).not.toHaveProperty('pressColor');
    expect(pressable().props).not.toHaveProperty('pressOpacity');
  });

  it("keeps the navigator's accessibility props, test id and label", async () => {
    await renderButton();

    expect(pressable().props).toMatchObject({
      testID: 'Map',
      'aria-label': 'Map',
      'aria-selected': true,
      role: 'tab',
    });
    expect(screen.getByText('Map')).toBeTruthy();
  });

  it('still switches tabs when pressed', async () => {
    await renderButton();

    await fireEvent.press(screen.getByTestId('Map'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
