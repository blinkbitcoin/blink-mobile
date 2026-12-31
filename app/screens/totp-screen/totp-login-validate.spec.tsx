import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockReset = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ reset: mockReset }),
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
          { testID: 'submit-code', onPress: () => send('654321') },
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

import { TotpLoginValidateScreen } from '@app/screens/totp-screen/totp-login-validate';
import { AxiosError, AxiosHeaders } from 'axios';

loadLocale('en');

const makeRoute = (
  params: RootStackParamList['totpLoginValidate'],
): RouteProp<RootStackParamList, 'totpLoginValidate'> => ({
  key: 'totpLoginValidate',
  name: 'totpLoginValidate',
  params,
});

const renderScreen = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <TotpLoginValidateScreen route={makeRoute({ authToken: 'auth-token-1' })} />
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
    'Request failed with status code 422',
    'ERR_BAD_REQUEST',
    undefined,
    { sent: true },
    {
      data,
      status: 422,
      statusText: 'Unprocessable Entity',
      headers: { 'x-test': '1' },
      config: { headers: new AxiosHeaders() },
    },
  );

describe('TotpLoginValidateScreen', () => {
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

  it('passes the authenticator header, no loading and no error to the code input', async () => {
    await renderScreen();

    expect(screen.getByTestId('header')).toHaveTextContent(
      'Enter the 6-digit code from your authenticator app to log in. This code changes every 30 seconds.',
    );
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });

  it('lets the code input set the error message', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('set-error'));

    expect(screen.getByTestId('error')).toHaveTextContent('manual error');
  });

  it('posts the code with the auth token and logs in on a 200 response', async () => {
    mockAxios.mockResolvedValue({ status: 200, data: {} });
    await renderScreen();

    await submitCode();

    expect(mockAxios).toHaveBeenCalledWith({
      url: 'https://auth.example.test/auth/totp/validate',
      method: 'POST',
      data: { totpCode: '654321', authToken: 'auth-token-1' },
    });
    expect(mockLogLogin).toHaveBeenCalledWith({ method: 'email-2fa' });
    expect(mockSaveProfile).toHaveBeenCalledWith('auth-token-1');
    expect(mockReset).toHaveBeenCalledWith({ routes: [{ name: 'Primary' }] });
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('does nothing on a successful response whose status is not 200', async () => {
    // Looks off: a non-200 2xx response leaves the user on the screen with no feedback
    mockAxios.mockResolvedValue({ status: 204, data: {} });
    await renderScreen();

    await submitCode();

    expect(mockLogLogin).not.toHaveBeenCalled();
    expect(mockSaveProfile).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
    expect(screen.getByTestId('error')).toHaveTextContent('');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('reports loading while the request is pending', async () => {
    let resolveRequest: (value: unknown) => void = () => {};
    mockAxios.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    await renderScreen();

    // fireEvent awaits the handler's promise, which is the pending request itself, so
    // start the press without awaiting it and observe the state while it is in flight.
    const pressing = fireEvent.press(screen.getByTestId('submit-code'));
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('true'));

    await act(async () => {
      resolveRequest({ status: 200 });
      await pressing;
    });
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it("shows the server's error field when the response carries one", async () => {
    const error = axiosErrorWithResponse({ error: 'Invalid TOTP code' });
    mockAxios.mockRejectedValue(error);
    await renderScreen();

    await submitCode();

    expect(errorSpy).toHaveBeenCalledWith(error, 'error axios');
    expect(logSpy).toHaveBeenCalledWith('Request failed with status code 422');
    expect(logSpy).toHaveBeenCalledWith({ error: 'Invalid TOTP code' });
    expect(logSpy).toHaveBeenCalledWith(422);
    expect(logSpy).not.toHaveBeenCalledWith({ sent: true });
    expect(screen.getByTestId('error')).toHaveTextContent('Invalid TOTP code');
    expect(mockSaveProfile).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('falls back to the axios message when the response has no error field', async () => {
    mockAxios.mockRejectedValue(axiosErrorWithResponse({}));
    await renderScreen();

    await submitCode();

    expect(screen.getByTestId('error')).toHaveTextContent('Request failed with status code 422');
  });

  it('logs the request and shows the axios message when no response was received', async () => {
    mockAxios.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK', undefined, { sent: true }),
    );
    await renderScreen();

    await submitCode();

    expect(logSpy).toHaveBeenCalledWith({ sent: true });
    expect(logSpy).toHaveBeenCalledWith(undefined);
    expect(screen.getByTestId('error')).toHaveTextContent('Network Error');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('only logs an error that is not from axios and shows nothing', async () => {
    const error = new Error('boom');
    mockAxios.mockRejectedValue(error);
    await renderScreen();

    await submitCode();

    expect(errorSpy).toHaveBeenCalledWith(error, 'error axios');
    expect(logSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('error')).toHaveTextContent('');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('stops loading and does not log in when analytics throws after a 200', async () => {
    mockAxios.mockResolvedValue({ status: 200 });
    mockLogLogin.mockImplementationOnce(() => {
      throw new Error('analytics down');
    });
    await renderScreen();

    await submitCode();

    expect(errorSpy).toHaveBeenCalledWith(new Error('analytics down'), 'error axios');
    expect(mockSaveProfile).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });
});
