import { MockedProvider } from '@apollo/client/testing/react';
import { createCache } from '@app/graphql/cache';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { PhoneValidationStackParamList } from '@app/navigation/stack-param-lists';
import { ErrorType, useTelegramLogin } from '@app/screens/telegram-login-screen/telegram-auth';
import { TelegramLoginScreen } from '@app/screens/telegram-login-screen/telegram-login-validate';
import type { RouteProp } from '@react-navigation/native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

// Mock useTelegramLogin
jest.mock('@app/screens/telegram-login-screen/telegram-auth', () => {
  const actual = jest.requireActual('@app/screens/telegram-login-screen/telegram-auth');
  return {
    ...actual,
    useTelegramLogin: jest.fn(),
  };
});

const mockUseTelegramLogin = useTelegramLogin as jest.Mock;

const mockRoute: RouteProp<PhoneValidationStackParamList, 'telegramLoginValidate'> = {
  key: 'telegram-login',
  name: 'telegramLoginValidate',
  params: {
    phone: '+50378662557',
    type: 'Login',
  },
};

const TelegramLogin = ({
  mockRoute,
}: {
  mockRoute: RouteProp<PhoneValidationStackParamList, 'telegramLoginValidate'>;
}) => (
  <MockedProvider cache={createCache()}>
    <TelegramLoginScreen route={mockRoute} />
  </MockedProvider>
);

describe('Telegram Login Screen', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');

    // Default mock
    mockUseTelegramLogin.mockReturnValue({
      loading: false,
      error: null,
      isPollingForAuth: false,
      handleTelegramLogin: jest.fn(),
    });
  });

  it('renders login button', async () => {
    await render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.loginWithTelegram())).toBeTruthy();
    });
  });

  it('renders screen title and description', async () => {
    await render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy();
      expect(screen.getByText(LL.TelegramValidationScreen.description())).toBeTruthy();
    });
  });

  it('renders BlinkInfo while polling', async () => {
    mockUseTelegramLogin.mockReturnValueOnce({
      loading: false,
      error: null,
      isPollingForAuth: true,
      handleTelegramLogin: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.waitingForAuthorization())).toBeTruthy();
    });
  });

  it('renders BlinkErrorBox when error exists', async () => {
    mockUseTelegramLogin.mockReturnValueOnce({
      loading: false,
      error: ErrorType.OpenAppError,
      isPollingForAuth: false,
      handleTelegramLogin: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.errorOpenAppError())).toBeTruthy();
    });
  });

  const renderWithHook = async (
    hookValue: Partial<ReturnType<typeof useTelegramLogin>> | Record<string, unknown>,
    route = mockRoute,
  ) => {
    const handleTelegramLogin = jest.fn();
    mockUseTelegramLogin.mockReturnValue({
      loading: false,
      error: null,
      isPollingForAuth: false,
      handleTelegramLogin,
      ...hookValue,
    });
    await render(
      <ContextForScreen>
        <TelegramLogin mockRoute={route} />
      </ContextForScreen>,
    );
    return handleTelegramLogin;
  };

  it.each([
    [ErrorType.FetchParamsError, () => LL.TelegramValidationScreen.errorFetchParams()],
    [ErrorType.FetchLoginError, () => LL.TelegramValidationScreen.errorFetchLogin()],
    [ErrorType.TimeoutError, () => LL.TelegramValidationScreen.errorAuthTimeout()],
    [ErrorType.OpenAppError, () => LL.TelegramValidationScreen.errorOpenAppError()],
  ])('translates the %s error', async (error, expected) => {
    await renderWithHook({ error });

    expect(await screen.findByText(expected())).toBeTruthy();
  });

  it('shows an unknown error message as it is', async () => {
    await renderWithHook({ error: 'Phone already used' });

    expect(await screen.findByText('Phone already used')).toBeTruthy();
  });

  it('shows no error box when the error is not a string', async () => {
    await renderWithHook({ error: { code: 42 } });

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy();
    });
    for (const message of [
      LL.TelegramValidationScreen.errorFetchParams(),
      LL.TelegramValidationScreen.errorFetchLogin(),
      LL.TelegramValidationScreen.errorAuthTimeout(),
      LL.TelegramValidationScreen.errorOpenAppError(),
    ]) {
      expect(screen.queryByText(message)).toBeNull();
    }
  });

  it('shows no polling info when not polling', async () => {
    await renderWithHook({});

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy();
    });
    expect(screen.queryByText(LL.TelegramValidationScreen.waitingForAuthorization())).toBeNull();
  });

  it('passes the phone and onboarding flag to the hook and starts the login on mount', async () => {
    const handleTelegramLogin = await renderWithHook(
      {},
      { ...mockRoute, params: { ...mockRoute.params, onboarding: true } },
    );

    await waitFor(() => {
      expect(handleTelegramLogin).toHaveBeenCalled();
    });
    expect(mockUseTelegramLogin).toHaveBeenCalledWith('+50378662557', true);
  });

  it('starts the login again when the button is pressed', async () => {
    const handleTelegramLogin = await renderWithHook({});
    await waitFor(() => {
      expect(handleTelegramLogin).toHaveBeenCalledTimes(1);
    });

    await fireEvent.press(screen.getByText(LL.TelegramValidationScreen.loginWithTelegram()));

    expect(handleTelegramLogin).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['loading', { loading: true }],
    ['polling', { isPollingForAuth: true }],
  ])('shows the button as busy while %s', async (_label, hookValue) => {
    await renderWithHook(hookValue);

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy();
    });
    expect(screen.queryByText(LL.TelegramValidationScreen.loginWithTelegram())).toBeNull();
  });
});
