import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import theme from '@app/rne-theme/theme';
import { TouchableHighlight } from '@app/utils/touchable-wrapper';
import { type ButtonProps, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';

/** Records the props BlinkSecondaryButton hands the themed Button, which still renders. */
const mockButtonProps = jest.fn();
jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('@rn-vui/themed')>('@rn-vui/themed');
  const Button = (props: ButtonProps) => {
    mockButtonProps(props);
    return ReactActual.createElement(actual.Button as React.ElementType, props);
  };
  return { ...actual, Button };
});

/** Records the props the React Native TouchableHighlight receives, which still renders. */
const mockRNTouchableHighlightProps = jest.fn();
jest.mock('react-native/Libraries/Components/Touchable/TouchableHighlight', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual(
    'react-native/Libraries/Components/Touchable/TouchableHighlight',
  ).default;
  const TouchableHighlightMock = (props: Record<string, unknown>) => {
    mockRNTouchableHighlightProps(props);
    return ReactActual.createElement(actual, props);
  };
  return { __esModule: true, default: TouchableHighlightMock };
});

/** Stands BlinkIcon in with a host element carrying the props it was handed. */
jest.mock('@app/components/atomic/blink-icon', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@app/components/atomic/blink-icon'),
    BlinkIcon: (props: Record<string, unknown>) => ReactActual.createElement('BlinkIcon', props),
  };
});

type Props = React.ComponentProps<typeof BlinkSecondaryButton>;

const renderButton = async (props: Partial<Props> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BlinkSecondaryButton title="Back" onPress={() => {}} {...props} />
    </ThemeProvider>,
  );

const titleStyle = () => StyleSheet.flatten(screen.getByText('Back').props.style) as TextStyle;

const buttonProps = (): ButtonProps & { underlayColor?: string; activeOpacity?: number } =>
  mockButtonProps.mock.lastCall?.[0];

const blinkIcons = () => screen.container.queryAll((node) => node.type === 'BlinkIcon');

const blinkIcon = () => {
  const icons = blinkIcons();
  expect(icons).toHaveLength(1);
  return icons[0];
};

describe('BlinkSecondaryButton', () => {
  it('renders the title in the primary colour and calls onPress', async () => {
    const onPress = jest.fn();
    await renderButton({ onPress });

    expect(titleStyle()).toMatchObject({
      color: light.accent,
      fontSize: 20,
      lineHeight: 24,
      fontFamily: fonts.bold,
    });

    await fireEvent.press(screen.getByText('Back'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes its testID from a string title, and skips it for a rendered one', async () => {
    await renderButton();
    expect(screen.getByTestId('Back')).toBeTruthy();
    await screen.unmount();

    await renderButton({ title: <Text>Back</Text> });
    expect(screen.getByText('Back')).toBeTruthy();
    expect(screen.queryByTestId('Back')).toBeNull();
  });

  it('uses a transparent, see-through touchable', async () => {
    await renderButton();

    const props = buttonProps();
    expect(props.TouchableComponent).toBe(TouchableHighlight);
    expect(props.underlayColor).toBe(light.transparent);
    expect(props.activeOpacity).toBe(0.7);
    expect(props.buttonStyle).toEqual({ backgroundColor: light.transparent });
    expect(props.disabledStyle).toEqual({
      opacity: 0.35,
      backgroundColor: light.transparent,
    });
    expect(props.loadingProps).toEqual({ color: light.accent });
    expect(mockRNTouchableHighlightProps.mock.lastCall?.[0].underlayColor).toBe(light.transparent);
  });

  it('greys out the title, disabled title and icon when grey', async () => {
    await renderButton({ grey: true, iconName: 'close' });

    expect(titleStyle().color).toBe(light.textDisabled);
    expect(StyleSheet.flatten(buttonProps().disabledTitleStyle)).toEqual({
      color: light.textDisabled,
    });
    expect(blinkIcon().props.color).toBe(light.textDisabled);
  });

  it('keeps the disabled title in the primary colour when not grey', async () => {
    await renderButton({ disabled: true });

    expect(StyleSheet.flatten(buttonProps().disabledTitleStyle)).toEqual({ color: light.accent });
  });

  it("puts the caller's disabled title style after its own", async () => {
    await renderButton({ disabled: true, disabledTitleStyle: { color: '#123456' } });

    expect(StyleSheet.flatten(buttonProps().disabledTitleStyle)).toEqual({ color: '#123456' });
  });

  it("puts the caller's title style after its own", async () => {
    await renderButton({ titleStyle: { color: '#123456' } });

    expect(titleStyle().color).toBe('#123456');
  });

  it('renders no icon without an icon name', async () => {
    await renderButton();

    expect(blinkIcons()).toHaveLength(0);
    expect(buttonProps().icon).toBeUndefined();
  });

  it('renders an 18pt primary icon spaced on both sides by default', async () => {
    await renderButton({ iconName: 'close' });

    expect(blinkIcon().props).toMatchObject({
      name: 'close',
      size: 18,
      color: light.accent,
      style: { marginRight: 10, marginLeft: 10 },
    });
  });

  it('drops the outer margin of an icon on the right', async () => {
    await renderButton({ iconName: 'close', iconPosition: 'right' });

    expect(blinkIcon().props.style).toEqual({
      marginRight: 0,
      marginLeft: 10,
    });
  });

  it('drops the outer margin of an icon on the left', async () => {
    await renderButton({ iconName: 'close', iconPosition: 'left' });

    expect(blinkIcon().props.style).toEqual({
      marginRight: 10,
      marginLeft: 0,
    });
  });

  it('shows a primary-coloured spinner while loading', async () => {
    await renderButton({ loading: true });

    expect(
      screen.container.queryAll((node) => node.type === 'ActivityIndicator')[0].props.color,
    ).toBe(light.accent);
  });
});
