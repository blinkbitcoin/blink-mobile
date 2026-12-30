import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace }),
}));

const mockSaveProfile = jest.fn();
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { authUrl: 'https://auth.example.test' } },
  }),
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));

const mockLogLogin = jest.fn();
jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logLogin: mockLogLogin,
  })),
);

const mockAxios = jest.fn();
jest.mock('axios', () => {
  const actual = jest.requireActual('axios');
  return {
    __esModule: true,
    default: (...args: unknown[]) => mockAxios(...args),
    isAxiosError: actual.isAxiosError,
    AxiosError: actual.AxiosError,
    AxiosHeaders: actual.AxiosHeaders,
  };
});

// CodeInput is replaced by a probe that exposes the props the screen passes it
jest.mock('@app/components/code-input', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    CodeInput: ({
      send,
      header,
      loading,
      errorMessage,
      setErrorMessage,
    }: {
      send: (code: string) => void;
      header: string;
      loading: boolean;
      errorMessage: string;
      setErrorMessage: (msg: string) => void;
    }) =>
      ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(Text, { testID: 'header' }, header),
        ReactActual.createElement(Text, { testID: 'loading' }, String(loading)),
        ReactActual.createElement(Text, { testID: 'error' }, errorMessage),
        ReactActual.createElement(
          Pressable,
          { testID: 'submit-code', onPress: () => send('123456') },
          ReactActual.createElement(Text, null, 'submit'),
        ),
        ReactActual.createElement(
          Pressable,
          { testID: 'set-error', onPress: () => setErrorMessage('manual error') },
          ReactActual.createElement(Text, null, 'set error'),
        ),
      ),
  };
});

import { EmailLoginValidateScreen } from '@app/screens/email-login-screen/email-login-validate';
import { AxiosError, AxiosHeaders } from 'axios';

loadLocale('en');

const makeRoute = (
  params: RootStackParamList['emailLoginValidate'],
): RouteProp<RootStackParamList, 'emailLoginValidate'> => ({
  key: 'emailLoginValidate',
  name: 'emailLoginValidate',
  params,
});

const renderScreen = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <EmailLoginValidateScreen
          route={makeRoute({ emailLoginId: 'login-id-1', email: 'someone@example.com' })}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const submitCode = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByTestId('submit-code'));
  });
};

const axiosErrorWithResponse = (data: unknown) =>
  new AxiosError(
    'Request failed with status code 400',
    'ERR_BAD_REQUEST',
    undefined,
    { sent: true },
    {
      data,
      status: 400,
      statusText: 'Bad Request',
      headers: { 'x-test': '1' },
      config: { headers: new AxiosHeaders() },
    },
  );

describe('EmailLoginValidateScreen', () => {
  let logSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('passes a header naming the email, no loading and no error to the code input', async () => {
    await renderScreen();

    expect(screen.getByTestId('header')).toHaveTextContent(
      'If there is an account attached to someone@example.com, you should have received 6 digits code to enter below.',
      { exact: false },
    );
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });

  it('lets the code input set the error message', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('set-error'));

    expect(screen.getByTestId('error')).toHaveTextContent('manual error');
  });

  it('posts the code with the login id and logs in when no TOTP is required', async () => {
    mockAxios.mockResolvedValue({
      data: { result: { authToken: 'token-1', totpRequired: false } },
    });
    await renderScreen();

    await submitCode();

    expect(mockAxios).toHaveBeenCalledWith({
      url: 'https://auth.example.test/auth/email/login',
      method: 'POST',
      data: { code: '123456', emailLoginId: 'login-id-1' },
    });
    expect(mockLogLogin).toHaveBeenCalledWith({ method: 'email' });
    expect(mockSaveProfile).toHaveBeenCalledWith('token-1');
    expect(mockReplace).toHaveBeenCalledWith('Primary');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('navigates to TOTP validation with the token when TOTP is required', async () => {
    mockAxios.mockResolvedValue({
      data: { result: { authToken: 'token-1', totpRequired: true } },
    });
    await renderScreen();

    await submitCode();

    expect(mockNavigate).toHaveBeenCalledWith('totpLoginValidate', {
      authToken: 'token-1',
    });
    expect(mockSaveProfile).not.toHaveBeenCalled();
    expect(mockLogLogin).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('reports loading while the request is pending', async () => {
    let resolveRequest: (value: unknown) => void = () => {};
    mockAxios.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    await renderScreen();

    // Not awaited: the press resolves only once the pending request has settled.
    const press = fireEvent.press(screen.getByTestId('submit-code'));
    await waitFor(() => expect(mockAxios).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await act(async () => {
      resolveRequest({ data: { result: { authToken: 'token-1', totpRequired: false } } });
      await press;
    });
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('logs a missing auth token error without showing it when the server returns no token', async () => {
    mockAxios.mockResolvedValue({ data: { result: { authToken: null } } });
    await renderScreen();

    await submitCode();

    // Looks off: the "Missing auth token" error is only logged; the user sees no error
    expect(errorSpy).toHaveBeenCalledWith(new Error('Missing auth token'), 'error axios');
    expect(screen.getByTestId('error')).toHaveTextContent('');
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it("shows the server's error field when the response carries one", async () => {
    mockAxios.mockRejectedValue(axiosErrorWithResponse({ error: 'Invalid code' }));
    await renderScreen();

    await submitCode();

    expect(screen.getByTestId('error')).toHaveTextContent('Invalid code');
    expect(logSpy).toHaveBeenCalledWith(400);
    expect(logSpy).not.toHaveBeenCalledWith({ sent: true });
    expect(mockSaveProfile).not.toHaveBeenCalled();
  });

  it('falls back to the axios message when the response has no error field', async () => {
    mockAxios.mockRejectedValue(axiosErrorWithResponse({}));
    await renderScreen();

    await submitCode();

    expect(screen.getByTestId('error')).toHaveTextContent('Request failed with status code 400');
  });

  it('logs the request and shows the axios message when no response was received', async () => {
    mockAxios.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK', undefined, { sent: true }),
    );
    await renderScreen();

    await submitCode();

    expect(logSpy).toHaveBeenCalledWith({ sent: true });
    expect(screen.getByTestId('error')).toHaveTextContent('Network Error');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });
});
