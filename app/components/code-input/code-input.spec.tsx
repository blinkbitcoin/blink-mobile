import { CodeInput } from '@app/components/code-input';
import theme from '@app/rne-theme/theme';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ActivityIndicator, Text as ReactNativeText, View } from 'react-native';

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: React.PropsWithChildren) => <View>{children}</View>,
}));

jest.mock('@app/components/atomic/galoy-error-box', () => ({
  GaloyErrorBox: ({ errorMessage }: { errorMessage: string }) => (
    <ReactNativeText testID="error-box">{errorMessage}</ReactNativeText>
  ),
}));

// The spinner takes its color from the navigation theme, not the rn-vui one.
const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: '#0a0b0c' },
};

const Wrapper = ({ children }: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <NavigationContainer theme={navigationTheme}>{children}</NavigationContainer>
  </ThemeProvider>
);

const renderCodeInput = (props: Partial<React.ComponentProps<typeof CodeInput>> = {}) => {
  const send = jest.fn();
  const setErrorMessage = jest.fn();
  const utils = render(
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
  it('renders the header and an empty input with a six-zero placeholder', () => {
    const { getByText, getByTestId } = renderCodeInput();

    expect(getByText('Enter the code')).toBeTruthy();
    const input = getByTestId('code-input');
    expect(input.props.placeholder).toBe('000000');
    expect(input.props.value).toBe('');
    expect(input.props.keyboardType).toBe('numeric');
    expect(input.props.textContentType).toBe('oneTimeCode');
  });

  it('clears the error and keeps a partial, trimmed code without sending it', () => {
    const { getByTestId, send, setErrorMessage } = renderCodeInput();

    fireEvent.changeText(getByTestId('code-input'), ' 123 ');

    expect(setErrorMessage).toHaveBeenCalledWith('');
    expect(getByTestId('code-input').props.value).toBe('123');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the code once six digits are entered', () => {
    const { getByTestId, send } = renderCodeInput();

    fireEvent.changeText(getByTestId('code-input'), '123456 ');

    expect(send).toHaveBeenCalledWith('123456');
    expect(getByTestId('code-input').props.value).toBe('123456');
  });

  it('ignores input longer than six characters', () => {
    const { getByTestId, send, setErrorMessage } = renderCodeInput();

    fireEvent.changeText(getByTestId('code-input'), '12');
    setErrorMessage.mockClear();
    fireEvent.changeText(getByTestId('code-input'), '1234567');

    expect(setErrorMessage).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(getByTestId('code-input').props.value).toBe('12');
  });

  it('shows the error message when there is one', () => {
    const { getByTestId } = renderCodeInput({ errorMessage: 'Wrong code' });

    expect(getByTestId('error-box')).toHaveTextContent('Wrong code');
  });

  it('shows no error box for an empty error message', () => {
    const { queryByTestId } = renderCodeInput({ errorMessage: '' });

    expect(queryByTestId('error-box')).toBeNull();
  });

  it('shows a spinner only while loading', () => {
    const { rerender } = renderCodeInput();
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();

    rerender(
      <CodeInput
        send={jest.fn()}
        header="Enter the code"
        loading
        errorMessage={undefined}
        setErrorMessage={jest.fn()}
      />,
    );

    const spinner = screen.UNSAFE_queryByType(ActivityIndicator);
    expect(spinner?.props.size).toBe('large');
    expect(spinner?.props.color).toBe('#0a0b0c');
  });
});
