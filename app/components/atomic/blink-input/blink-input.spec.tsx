import { BlinkInput } from '@app/components/atomic/blink-input';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import type { InputRef } from '@app/types/themed-input.types';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

// The themed Input stands in as a host element carrying the container style it is
// handed, wrapping a real TextInput that gets every other prop and the ref.
jest.mock('@rn-vui/themed', () => {
  const actual = jest.requireActual('@rn-vui/themed');
  const ReactActual = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  const Input = ReactActual.forwardRef(
    (
      { inputContainerStyle, ...rest }: { inputContainerStyle?: unknown },
      ref: React.Ref<unknown>,
    ) =>
      ReactActual.createElement(
        View,
        { testID: 'themed-input', inputContainerStyle },
        ReactActual.createElement(TextInput, { ...rest, ref }),
      ),
  );
  return { ...actual, Input };
});

type Props = React.ComponentProps<typeof BlinkInput>;

const renderInput = async (props: Partial<Props> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BlinkInput placeholder="Amount" {...props} />
    </ThemeProvider>,
  );

const containerStyle = () => screen.getByTestId('themed-input').props.inputContainerStyle;

const focusedStyle = { borderBottomColor: light.textDisabled };

describe('BlinkInput', () => {
  it("starts unfocused, keeping the caller's container style", async () => {
    const callerStyle = { marginTop: 4 };
    await renderInput({ inputContainerStyle: callerStyle });

    expect(containerStyle()).toEqual([callerStyle, null]);
  });

  it('starts focused when initIsFocused is set', async () => {
    await renderInput({ initIsFocused: true });

    expect(containerStyle()).toEqual([undefined, focusedStyle]);
  });

  it('turns on the focused underline on focus and off on blur, telling the caller', async () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    await renderInput({ onFocus, onBlur });
    const field = screen.getByPlaceholderText('Amount');

    await fireEvent(field, 'focus', { nativeEvent: { target: 1 } });
    expect(containerStyle()).toEqual([undefined, focusedStyle]);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onFocus).toHaveBeenCalledWith({ nativeEvent: { target: 1 } });

    await fireEvent(field, 'blur', { nativeEvent: { target: 1 } });
    expect(containerStyle()).toEqual([undefined, null]);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('tracks focus without caller handlers', async () => {
    await renderInput();
    const field = screen.getByPlaceholderText('Amount');

    await fireEvent(field, 'focus');
    expect(containerStyle()).toEqual([undefined, focusedStyle]);

    await fireEvent(field, 'blur');
    expect(containerStyle()).toEqual([undefined, null]);
  });

  it('turns autocomplete off, even when the caller asks for it', async () => {
    await renderInput({ autoComplete: 'email' });

    expect(screen.getByPlaceholderText('Amount').props.autoComplete).toBe('off');
  });

  it('forwards its ref to the underlying input', async () => {
    const ref = React.createRef<InputRef>();
    await renderInput({ ref });

    expect(ref.current).not.toBeNull();
    expect(typeof ref.current?.focus).toBe('function');
  });
});
