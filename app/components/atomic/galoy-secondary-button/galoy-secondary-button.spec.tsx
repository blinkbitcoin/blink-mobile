import { GaloyIcon } from '@app/components/atomic/galoy-icon';
import { GaloySecondaryButton } from '@app/components/atomic/galoy-secondary-button';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { TouchableHighlight } from '@app/utils/touchable-wrapper';
import { Button, type ButtonProps, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import {
  ActivityIndicator,
  TouchableHighlight as RNTouchableHighlight,
  StyleSheet,
  Text,
  type TextStyle,
} from 'react-native';

type Props = React.ComponentProps<typeof GaloySecondaryButton>;

const renderButton = (props: Partial<Props> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <GaloySecondaryButton title="Back" onPress={() => {}} {...props} />
    </ThemeProvider>,
  );

const titleStyle = () => StyleSheet.flatten(screen.getByText('Back').props.style) as TextStyle;

const buttonProps = () => screen.UNSAFE_getByType(Button as React.ComponentType<ButtonProps>).props;

describe('GaloySecondaryButton', () => {
  it('renders the title in the primary colour and calls onPress', () => {
    const onPress = jest.fn();
    renderButton({ onPress });

    expect(titleStyle()).toMatchObject({
      color: light.primary,
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '600',
    });

    fireEvent.press(screen.getByText('Back'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes its testID from a string title, and skips it for a rendered one', () => {
    renderButton();
    expect(screen.getByTestId('Back')).toBeTruthy();
    screen.unmount();

    renderButton({ title: <Text>Back</Text> });
    expect(screen.getByText('Back')).toBeTruthy();
    expect(screen.queryByTestId('Back')).toBeNull();
  });

  it('uses a transparent, see-through touchable', () => {
    renderButton();

    const props = buttonProps();
    expect(props.TouchableComponent).toBe(TouchableHighlight);
    expect(props.underlayColor).toBe(light.transparent);
    expect(props.activeOpacity).toBe(0.7);
    expect(props.buttonStyle).toEqual({ backgroundColor: light.transparent });
    expect(props.disabledStyle).toEqual({
      opacity: 0.35,
      backgroundColor: light.transparent,
    });
    expect(props.loadingProps).toEqual({ color: light.primary });
    expect(screen.UNSAFE_getByType(RNTouchableHighlight).props.underlayColor).toBe(
      light.transparent,
    );
  });

  it('greys out the title, disabled title and icon when grey', () => {
    renderButton({ grey: true, iconName: 'close' });

    expect(titleStyle().color).toBe(light.grey3);
    expect(buttonProps().disabledTitleStyle).toEqual({ color: light.grey3 });
    expect(screen.UNSAFE_getByType(GaloyIcon).props.color).toBe(light.grey3);
  });

  it('keeps the disabled title in the primary colour when not grey', () => {
    renderButton({ disabled: true });

    expect(buttonProps().disabledTitleStyle).toEqual({ color: light.primary });
  });

  it("puts the caller's title style after its own", () => {
    renderButton({ titleStyle: { color: '#123456' } });

    expect(titleStyle().color).toBe('#123456');
  });

  it('renders no icon without an icon name', () => {
    renderButton();

    expect(screen.UNSAFE_queryByType(GaloyIcon)).toBeNull();
    expect(buttonProps().icon).toBeUndefined();
  });

  it('renders an 18pt primary icon spaced on both sides by default', () => {
    renderButton({ iconName: 'close' });

    expect(screen.UNSAFE_getByType(GaloyIcon).props).toMatchObject({
      name: 'close',
      size: 18,
      color: light.primary,
      style: { marginRight: 10, marginLeft: 10 },
    });
  });

  it('drops the outer margin of an icon on the right', () => {
    renderButton({ iconName: 'close', iconPosition: 'right' });

    expect(screen.UNSAFE_getByType(GaloyIcon).props.style).toEqual({
      marginRight: 0,
      marginLeft: 10,
    });
  });

  it('drops the outer margin of an icon on the left', () => {
    renderButton({ iconName: 'close', iconPosition: 'left' });

    expect(screen.UNSAFE_getByType(GaloyIcon).props.style).toEqual({
      marginRight: 10,
      marginLeft: 0,
    });
  });

  it('shows a primary-coloured spinner while loading', () => {
    renderButton({ loading: true });

    expect(screen.UNSAFE_getByType(ActivityIndicator).props.color).toBe(light.primary);
  });
});
