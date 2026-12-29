import {
  MnemonicWordInput,
  type MnemonicWordInputHandle,
} from '@app/components/mnemonic-word-input';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';

import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { createRef } from 'react';
import { StyleSheet } from 'react-native';
import type { JsonElement as ReactTestRendererJSON } from 'test-renderer';

const defaultProps = {
  index: 0,
  value: '',
  placeholder: 'Word 1',
  onChangeText: jest.fn(),
  onFocus: jest.fn(),
};

const renderInput = async (props: Partial<React.ComponentProps<typeof MnemonicWordInput>>) =>
  render(
    <ThemeProvider theme={theme}>
      <MnemonicWordInput {...defaultProps} {...props} />
    </ThemeProvider>,
  );

describe('MnemonicWordInput', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /** The design starts the placeholder at the field's padding, so an empty field
   *  keeps no room for the number. */
  it('leaves the number out while the input is empty', async () => {
    const { queryByText } = await renderInput({ value: '' });

    expect(queryByText('1.')).toBeNull();
  });

  it('shows the number once the input has content', async () => {
    const { getByText } = await renderInput({ value: 'abandon', index: 4 });

    expect(getByText('5.')).toBeTruthy();
  });

  it('still says which word it takes once there is one in it', async () => {
    const { getByLabelText } = await renderInput({ value: 'abandon' });

    expect(getByLabelText('Word 1').props.value).toBe('abandon');
  });

  it('treats whitespace-only content as empty for the number', async () => {
    const { queryByText } = await renderInput({ value: '   ' });

    expect(queryByText('1.')).toBeNull();
  });

  it('pads the field 14 on the left and 10 on the right, as the design does', async () => {
    const root = (await renderInput({})).toJSON() as ReactTestRendererJSON;
    const style = StyleSheet.flatten(root.props.style);

    expect(style.paddingLeft).toBe(14);
    expect(style.paddingRight).toBe(10);
  });

  it('forwards text changes and focus to the callbacks', async () => {
    const onChangeText = jest.fn();
    const onFocus = jest.fn();
    const { getByTestId } = await renderInput({ onChangeText, onFocus, testID: 'my-input' });

    await fireEvent.changeText(getByTestId('my-input'), 'able');
    await fireEvent(getByTestId('my-input'), 'focus');

    expect(onChangeText).toHaveBeenCalledWith('able');
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('falls back to an index-derived testID', async () => {
    const { getByTestId } = await renderInput({ index: 3 });

    expect(getByTestId('word-input-3')).toBeTruthy();
  });

  it('marks the border for correct and wrong states', async () => {
    const correct = (await renderInput({ correct: true })).toJSON() as ReactTestRendererJSON;
    const wrong = (await renderInput({ wrong: true })).toJSON() as ReactTestRendererJSON;

    expect(StyleSheet.flatten(correct.props.style).borderColor).toBe(theme.lightColors?.success);
    expect(StyleSheet.flatten(wrong.props.style).borderColor).toBe(theme.lightColors?.error);
  });

  it('focuses the native input through the imperative handle', async () => {
    const ref = createRef<MnemonicWordInputHandle>();
    const { getByTestId } = await renderInput({ testID: 'focus-me' });
    await render(
      <ThemeProvider theme={theme}>
        <MnemonicWordInput {...defaultProps} testID="focus-me-2" ref={ref} />
      </ThemeProvider>,
    );

    expect(getByTestId('focus-me')).toBeTruthy();
    expect(() => ref.current?.focus()).not.toThrow();
    expect(ref.current).not.toBeNull();
  });
});
