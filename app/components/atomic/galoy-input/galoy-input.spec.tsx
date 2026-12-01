import { GaloyInput } from '@app/components/atomic/galoy-input';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import type { InputRef } from '@app/types/themed-input.types';
import { Input, type InputProps, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { TextInput } from 'react-native';

type Props = React.ComponentProps<typeof GaloyInput>;

const renderInput = (props: Partial<Props> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <GaloyInput placeholder="Amount" {...props} />
    </ThemeProvider>,
  );

const containerStyle = () =>
  screen.UNSAFE_getByType(Input as React.ComponentType<InputProps>).props.inputContainerStyle;

const focusedStyle = { borderBottomColor: light.grey3 };

describe('GaloyInput', () => {
  it("starts unfocused, keeping the caller's container style", () => {
    const callerStyle = { marginTop: 4 };
    renderInput({ inputContainerStyle: callerStyle });

    expect(containerStyle()).toEqual([callerStyle, null]);
  });

  it('starts focused when initIsFocused is set', () => {
    renderInput({ initIsFocused: true });

    expect(containerStyle()).toEqual([undefined, focusedStyle]);
  });

  it('turns on the focused underline on focus and off on blur, telling the caller', () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    renderInput({ onFocus, onBlur });
    const field = screen.getByPlaceholderText('Amount');

    fireEvent(field, 'focus', { nativeEvent: { target: 1 } });
    expect(containerStyle()).toEqual([undefined, focusedStyle]);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onFocus).toHaveBeenCalledWith({ nativeEvent: { target: 1 } });

    fireEvent(field, 'blur', { nativeEvent: { target: 1 } });
    expect(containerStyle()).toEqual([undefined, null]);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('tracks focus without caller handlers', () => {
    renderInput();
    const field = screen.getByPlaceholderText('Amount');

    fireEvent(field, 'focus');
    expect(containerStyle()).toEqual([undefined, focusedStyle]);

    fireEvent(field, 'blur');
    expect(containerStyle()).toEqual([undefined, null]);
  });

  it('turns autocomplete off, even when the caller asks for it', () => {
    renderInput({ autoComplete: 'email' });

    expect(screen.UNSAFE_getByType(TextInput).props.autoComplete).toBe('off');
  });

  it('forwards its ref to the underlying input', () => {
    const ref = React.createRef<InputRef>();
    renderInput({ ref });

    expect(ref.current).not.toBeNull();
    expect(typeof ref.current?.focus).toBe('function');
  });
});
