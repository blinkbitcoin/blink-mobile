import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { authUrl: 'https://auth.example.test' } },
  }),
}));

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

import { EmailLoginInitiateScreen } from '@app/screens/email-login-screen/email-login-initiate';
import { AxiosError, AxiosHeaders } from 'axios';

loadLocale('en');

const PLACEHOLDER = 'hal@finney.org';
const SEND = 'Send code';
const INVALID_EMAIL = 'Invalid email address. Are you sure you entered the right email?';

const renderScreen = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <EmailLoginInitiateScreen />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const typeEmail = async (email: string) => {
  await fireEvent.changeText(screen.getByTestId(PLACEHOLDER), email);
};

const pressSend = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(SEND));
  });
};

describe('EmailLoginInitiateScreen', () => {
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('renders the header, an empty email input and a disabled send button', async () => {
    await renderScreen();

    expect(
      screen.getByText("Enter your email address, and we'll send you an access code."),
    ).toBeTruthy();
    expect(screen.getByTestId(PLACEHOLDER).props.value).toBe('');
    expect(screen.getByTestId(PLACEHOLDER).props.placeholder).toBe(PLACEHOLDER);
    expect(screen.getByTestId(SEND)).toBeDisabled();
  });

  it('enables the send button once an email is typed', async () => {
    await renderScreen();

    await typeEmail('someone@example.com');

    expect(screen.getByTestId(PLACEHOLDER).props.value).toBe('someone@example.com');
    expect(screen.getByTestId(SEND)).toBeEnabled();
  });

  it('shows an invalid email error without calling the server when the email is malformed', async () => {
    await renderScreen();
    await typeEmail('not-an-email');

    await pressSend();

    expect(screen.getByText(INVALID_EMAIL)).toBeTruthy();
    expect(mockAxios).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('clears the error message when the input changes', async () => {
    await renderScreen();
    await typeEmail('not-an-email');
    await pressSend();
    expect(screen.getByText(INVALID_EMAIL)).toBeTruthy();

    await typeEmail('not-an-email2');

    expect(screen.queryByText(INVALID_EMAIL)).toBeNull();
  });

  it('posts the email to the auth service and navigates to validation with the returned login id', async () => {
    mockAxios.mockResolvedValue({ data: { result: 'login-id-1' } });
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    expect(mockAxios).toHaveBeenCalledTimes(1);
    expect(mockAxios).toHaveBeenCalledWith({
      url: 'https://auth.example.test/auth/email/code',
      method: 'POST',
      data: { email: 'someone@example.com' },
    });
    expect(mockNavigate).toHaveBeenCalledWith('emailLoginValidate', {
      emailLoginId: 'login-id-1',
      email: 'someone@example.com',
    });
    expect(logSpy).toHaveBeenCalledWith({ emailLoginId: 'login-id-1' });
  });

  it('shows the button as loading while the request is pending and clears it afterwards', async () => {
    let resolveRequest: (value: unknown) => void = () => {};
    mockAxios.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    // While loading, the button swaps its title for a spinner
    expect(screen.queryByText(SEND)).toBeNull();

    await act(async () => {
      resolveRequest({ data: { result: 'login-id-1' } });
    });

    expect(screen.getByText(SEND)).toBeTruthy();
  });

  it('warns and stays on the screen when the server returns no login id', async () => {
    mockAxios.mockResolvedValue({ data: { result: null } });
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    expect(warnSpy).toHaveBeenCalledWith('no flow returned');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByText(SEND)).toBeTruthy();
  });

  it('shows the axios error message when the server responds with an error', async () => {
    const response = {
      data: { error: 'rate limited' },
      status: 429,
      statusText: 'Too Many Requests',
      headers: { 'x-test': '1' },
      config: { headers: new AxiosHeaders() },
    };
    mockAxios.mockRejectedValue(
      new AxiosError(
        'Request failed with status code 429',
        'ERR_BAD_REQUEST',
        undefined,
        { sent: true },
        response,
      ),
    );
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    expect(screen.getByText('Request failed with status code 429')).toBeTruthy();
    expect(logSpy).toHaveBeenCalledWith({ error: 'rate limited' });
    expect(logSpy).toHaveBeenCalledWith(429);
    expect(logSpy).not.toHaveBeenCalledWith({ sent: true });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByText(SEND)).toBeTruthy();
  });

  it('logs the request and shows the error message when no response was received', async () => {
    mockAxios.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK', undefined, { sent: true }),
    );
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    expect(screen.getByText('Network Error')).toBeTruthy();
    expect(logSpy).toHaveBeenCalledWith({ sent: true });
  });

  it('logs but shows nothing when the failure is not an axios error', async () => {
    const failure = new Error('boom');
    mockAxios.mockRejectedValue(failure);
    await renderScreen();
    await typeEmail('someone@example.com');

    await pressSend();

    expect(errorSpy).toHaveBeenCalledWith(failure, 'error in setEmailMutation');
    expect(screen.queryByText('boom')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByText(SEND)).toBeTruthy();
  });
});
