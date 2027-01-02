import { CodeInput } from '@app/components/code-input';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Platform, Text as ReactNativeText, View } from 'react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: React.PropsWithChildren) => <View>{children}</View>,
}));

jest.mock('@app/components/atomic/blink-error-box', () => ({
  BlinkErrorBox: ({ errorMessage }: { errorMessage: string }) => (
    <ReactNativeText testID="error-box">{errorMessage}</ReactNativeText>
  ),
}));

// Host ActivityIndicator elements currently on screen.
const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

// The spinner takes its color from the navigation theme, not the rn-vui one.
const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: '#0a0b0c' },
};

loadLocale('en');

const Wrapper = ({ children }: React.PropsWithChildren) => (
  <TypesafeI18n locale="en">
    <ThemeProvider theme={theme}>
      <NavigationContainer theme={navigationTheme}>{children}</NavigationContainer>
    </ThemeProvider>
  </TypesafeI18n>
);

const renderCodeInput = async (props: Partial<React.ComponentProps<typeof CodeInput>> = {}) => {
  const send = jest.fn();
  const setErrorMessage = jest.fn();
  const utils = await render(
    <CodeInput
      send={send}
      header="Enter the code"
      loading={false}
      errorMessage={undefined}
      setErrorMessage={setErrorMessage}
      {...props}
    />,
    { wrapper: Wrapper },
  );
  return { ...utils, send, setErrorMessage };
};

describe('CodeInput', () => {
  it('renders the header and an empty input with a six-zero placeholder', async () => {
    const { getByText, getByTestId } = await renderCodeInput();

    expect(getByText('Enter the code')).toBeTruthy();
    const input = getByTestId('code-input');
    expect(input.props.placeholder).toBe('000000');
    expect(input.props.value).toBe('');
    expect(input.props.keyboardType).toBe('numeric');
    expect(input.props.textContentType).toBe('oneTimeCode');
  });

  it('clears the error and keeps a partial, trimmed code without sending it', async () => {
    const { getByTestId, send, setErrorMessage } = await renderCodeInput();

    await fireEvent.changeText(getByTestId('code-input'), ' 123 ');

    expect(setErrorMessage).toHaveBeenCalledWith('');
    expect(getByTestId('code-input').props.value).toBe('123');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the code once six digits are entered', async () => {
    const { getByTestId, send } = await renderCodeInput();

    await fireEvent.changeText(getByTestId('code-input'), '123456 ');

    expect(send).toHaveBeenCalledWith('123456');
    expect(getByTestId('code-input').props.value).toBe('123456');
  });

  it('ignores input longer than six characters', async () => {
    const { getByTestId, send, setErrorMessage } = await renderCodeInput();

    await fireEvent.changeText(getByTestId('code-input'), '12');
    setErrorMessage.mockClear();
    await fireEvent.changeText(getByTestId('code-input'), '1234567');

    expect(setErrorMessage).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(getByTestId('code-input').props.value).toBe('12');
  });

  /** Another code would show in the field, though the one checked is the first. */
  it('takes nothing typed while a code is checked', async () => {
    const { getByTestId, send, setErrorMessage } = await renderCodeInput({ loading: true });

    await fireEvent.changeText(getByTestId('code-input'), '654321');

    expect(send).not.toHaveBeenCalled();
    expect(setErrorMessage).not.toHaveBeenCalled();
    expect(getByTestId('code-input').props.value).toBe('');
  });

  it('shows the error message when there is one', async () => {
    const { getByTestId } = await renderCodeInput({ errorMessage: 'Wrong code' });

    expect(getByTestId('error-box')).toHaveTextContent('Wrong code');
  });

  it('shows no error box for an empty error message', async () => {
    const { queryByTestId } = await renderCodeInput({ errorMessage: '' });

    expect(queryByTestId('error-box')).toBeNull();
  });

  it('shows a spinner only while loading', async () => {
    const { rerender } = await renderCodeInput();
    expect(spinners()).toHaveLength(0);

    await rerender(
      <CodeInput
        send={jest.fn()}
        header="Enter the code"
        loading
        errorMessage={undefined}
        setErrorMessage={jest.fn()}
      />,
    );

    expect(spinners()).toHaveLength(1);
    const [spinner] = spinners();
    expect(spinner?.props.size).toBe('large');
    expect(spinner?.props.color).toBe('#0a0b0c');
  });

  describe('cursor', () => {
    const originalOS = Platform.OS;
    const field = () => screen.getByTestId('code-input');

    afterEach(() => {
      Platform.OS = originalOS;
    });

    /** Single-line, Android draws the cursor at the right end once the digits are deleted. */
    it('lays the field out multiline on Android, the return key submitting', async () => {
      Platform.OS = 'android';
      await renderCodeInput();

      expect(field().props.multiline).toBe(true);
      expect(field().props.submitBehavior).toBe('blurAndSubmit');
    });

    it('keeps the field single-line on iOS', async () => {
      Platform.OS = 'ios';
      await renderCodeInput();

      expect(field().props.multiline).toBe(false);
      expect(field().props.submitBehavior).toBeUndefined();
    });
  });

  it('fills the field, darker while it has focus, and starts focused', async () => {
    await renderCodeInput();
    const field = () => screen.getByTestId('code-input');

    await expectFocusFill({
      startsFocused: true,
      surfaces: () => [renderedBox(field())],
      focus: () => fireEvent(field(), 'focus'),
      blur: () => fireEvent(field(), 'blur'),
    });
  });
});
