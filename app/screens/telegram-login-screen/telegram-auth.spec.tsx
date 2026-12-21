/* eslint-disable camelcase */

import { BLINK_DEEP_LINK_PREFIX, TELEGRAM_CALLBACK_PATH } from '@app/config';
import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import { ErrorType, useTelegramLogin } from '@app/screens/telegram-login-screen/telegram-auth';
import { formatPublicKey } from '@app/utils/format-public-key';
import { act, renderHook } from '@testing-library/react-native';
import axios from 'axios';
import type React from 'react';
import { Linking } from 'react-native';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockNavigation = { navigate: mockNavigate, replace: mockReplace };

/**
 * Stands in for a screen focused from mount onwards: the effect runs in a real
 * useEffect and its cleanup is honoured, as react-navigation does.
 */
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useNavigation: () => mockNavigation,
    useFocusEffect: (effect: () => (() => void) | undefined) => {
      ReactActual.useEffect(effect, [effect]);
    },
  };
});

const mockLogLogin = jest.fn();
jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logLogin: (...args: unknown[]) => mockLogLogin(...args),
  })),
);

const mockSaveProfile = jest.fn();
const mockUpdateCurrentProfile = jest.fn();
const mockSessionProfile = {
  saveProfile: mockSaveProfile,
  updateCurrentProfile: mockUpdateCurrentProfile,
};
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { authUrl: 'https://api.blink.sv' } },
  }),
  useSaveSessionProfile: () => mockSessionProfile,
}));

const mockMutate = jest.fn();
const mockMutationOptions = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserLoginUpgradeTelegramMutation: (options: unknown) => {
    mockMutationOptions(options);
    return [mockMutate];
  },
}));

jest.mock('axios');

type UrlHandler = (event: { url: string }) => void;
const mockRemove = jest.fn();
let mockUrlHandler: UrlHandler | undefined;
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    openURL: jest.fn(),
    canOpenURL: jest.fn(),
    addEventListener: jest.fn((_event: string, handler: UrlHandler) => {
      mockUrlHandler = handler;
      return { remove: mockRemove };
    }),
  },
}));

const mockPost = axios.post as jest.Mock;
const mockCanOpenURL = Linking.canOpenURL as jest.Mock;
const mockOpenURL = Linking.openURL as jest.Mock;
const mockAddEventListener = Linking.addEventListener as jest.Mock;

const phone = '+50376543210';
const paramsResponse = {
  bot_id: '1111111111',
  scope: { data: ['phone_number'], v: 1 },
  public_key: 'mocked_public_key',
  nonce: 'mocked_nonce',
};
const callbackUrl = `${BLINK_DEEP_LINK_PREFIX}/${TELEGRAM_CALLBACK_PATH}`;
const successUrl = `${callbackUrl}&tg_passport=success`;
const POLL_MS = 5000;

const levelValue = (currentLevel: AccountLevel) => ({
  isAtLeastLevelZero: true,
  isAtLeastLevelOne: currentLevel !== AccountLevel.Zero,
  isAtLeastLevelTwo: false,
  isAtLeastLevelThree: false,
  currentLevel,
});

const renderTelegramLogin = async ({
  onboarding,
  level = AccountLevel.One,
}: {
  onboarding?: boolean;
  level?: AccountLevel;
} = {}) =>
  renderHook(
    () =>
      onboarding === undefined ? useTelegramLogin(phone) : useTelegramLogin(phone, onboarding),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <LevelContextProvider value={levelValue(level)}>{children}</LevelContextProvider>
      ),
    },
  );

type HookResult = Awaited<ReturnType<typeof renderTelegramLogin>>['result'];

const startLogin = async (result: HookResult) => {
  await act(async () => {
    await result.current.handleTelegramLogin();
  });
};

const sendDeepLink = async (url: string) => {
  await act(async () => {
    mockUrlHandler?.({ url });
  });
};

const tick = async () => {
  await act(async () => {
    jest.advanceTimersByTime(POLL_MS);
  });
};

const loginCalls = () =>
  mockPost.mock.calls.filter(
    ([url]) => url === 'https://api.blink.sv/auth/telegram-passport/login',
  );

describe('useTelegramLogin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUrlHandler = undefined;
    mockPost.mockReset();
    mockCanOpenURL.mockReset();
    mockOpenURL.mockReset();
    mockMutate.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('starting the login', () => {
    it('requests passport params and opens the Telegram app deep link', async () => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);

      const { result } = await renderTelegramLogin();
      expect(result.current).toEqual({
        loading: false,
        error: null,
        isPollingForAuth: false,
        handleTelegramLogin: expect.any(Function),
      });

      await startLogin(result);

      expect(mockPost).toHaveBeenCalledWith(
        'https://api.blink.sv/auth/telegram-passport/request-params',
        { phone },
      );
      const scope = encodeURIComponent(JSON.stringify(paramsResponse.scope));
      const publicKey = encodeURIComponent(formatPublicKey(paramsResponse.public_key));
      const callback = encodeURIComponent(callbackUrl);
      const query = `bot_id=${paramsResponse.bot_id}&scope=${scope}&public_key=${publicKey}&nonce=${paramsResponse.nonce}&callback_url=${callback}`;
      expect(mockCanOpenURL).toHaveBeenCalledWith(`tg://passport?${query}`);
      expect(mockOpenURL).toHaveBeenCalledWith(`tg://passport?${query}`);
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });

    it('opens the telegram.me fallback link when the app is not installed', async () => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(false);
      mockOpenURL.mockResolvedValueOnce(undefined);

      const { result } = await renderTelegramLogin();
      await startLogin(result);

      expect(mockOpenURL).toHaveBeenCalledWith(
        expect.stringMatching(/^https:\/\/telegram\.me\/telegrampassport\?bot_id=1111111111&/),
      );
    });

    it('reports loading while the passport params are being fetched', async () => {
      let resolveParams: (value: unknown) => void = () => undefined;
      mockPost.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveParams = resolve;
        }),
      );
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);

      const { result } = await renderTelegramLogin();
      let pending: Promise<void> = Promise.resolve();
      await act(async () => {
        pending = result.current.handleTelegramLogin();
      });
      expect(result.current.loading).toBe(true);

      await act(async () => {
        resolveParams({ data: paramsResponse });
        await pending;
      });
      expect(result.current.loading).toBe(false);
    });

    it('sets FetchParamsError when the params request fails', async () => {
      mockPost.mockRejectedValueOnce(new Error('network failed'));

      const { result } = await renderTelegramLogin();
      await startLogin(result);

      expect(result.current.error).toBe(ErrorType.FetchParamsError);
      expect(result.current.loading).toBe(false);
      expect(mockOpenURL).not.toHaveBeenCalled();
    });

    it('sets OpenAppError when Telegram cannot be opened', async () => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockRejectedValueOnce(new Error('no handler'));

      const { result } = await renderTelegramLogin();
      await startLogin(result);

      expect(result.current.error).toBe(ErrorType.OpenAppError);
    });

    it('falls back to a generic message when the failure carries no message', async () => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockRejectedValueOnce({});

      const { result } = await renderTelegramLogin();
      await startLogin(result);

      expect(result.current.error).toBe('Unexpected error occurred');
    });

    it('uses the raw message of an unexpected failure', async () => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockRejectedValueOnce(new Error('linking broke'));

      const { result } = await renderTelegramLogin();
      await startLogin(result);

      expect(result.current.error).toBe('linking broke');
    });

    it('clears a previous error when starting again', async () => {
      mockPost.mockRejectedValueOnce(new Error('network failed'));
      const { result } = await renderTelegramLogin();
      await startLogin(result);
      expect(result.current.error).toBe(ErrorType.FetchParamsError);

      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);
      await startLogin(result);

      expect(result.current.error).toBeNull();
    });

    it('asks for the upgrade mutation without a cache', async () => {
      await renderTelegramLogin();

      expect(mockMutationOptions).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
    });
  });

  describe('listening for the Telegram callback', () => {
    const startAndListen = async (options?: Parameters<typeof renderTelegramLogin>[0]) => {
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);
      const rendered = await renderTelegramLogin(options);
      await startLogin(rendered.result);
      return rendered;
    };

    it('does not subscribe to deep links before the login has started', async () => {
      await renderTelegramLogin();

      expect(mockAddEventListener).not.toHaveBeenCalled();
    });

    it('subscribes once the auth data is known and unsubscribes on unmount', async () => {
      jest.useFakeTimers();
      const { unmount } = await startAndListen();

      expect(mockAddEventListener).toHaveBeenCalledWith('url', expect.any(Function));
      await unmount();
      expect(mockRemove).toHaveBeenCalled();
    });

    it('ignores links for other paths', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(`${BLINK_DEEP_LINK_PREFIX}/other-path&tg_passport=success`);
      await tick();

      expect(result.current.isPollingForAuth).toBe(false);
      expect(loginCalls()).toHaveLength(0);
    });

    it('ignores callbacks that are not a success', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(`${callbackUrl}&tg_passport=cancel`);
      await tick();

      expect(result.current.isPollingForAuth).toBe(false);
      expect(loginCalls()).toHaveLength(0);
    });

    it('logs in with the auth token, saves the profile and goes to Primary', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      expect(result.current.isPollingForAuth).toBe(true);
      expect(loginCalls()).toHaveLength(0);

      mockPost.mockResolvedValueOnce({ data: { authToken: 'token-1' } });
      await tick();

      expect(mockPost).toHaveBeenLastCalledWith(
        'https://api.blink.sv/auth/telegram-passport/login',
        { phone, nonce: paramsResponse.nonce },
      );
      expect(mockLogLogin).toHaveBeenCalledWith({ method: 'telegram' });
      expect(mockSaveProfile).toHaveBeenCalledWith('token-1');
      expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('Primary');
      expect(result.current.isPollingForAuth).toBe(false);

      // polling stopped: no further login attempts
      await tick();
      expect(loginCalls()).toHaveLength(1);
    });

    it('sends the user to TOTP validation when the account requires it', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      mockPost.mockResolvedValueOnce({
        data: { authToken: 'token-2', totpRequired: true },
      });
      await tick();

      expect(mockNavigate).toHaveBeenCalledWith('totpLoginValidate', {
        authToken: 'token-2',
      });
      expect(mockSaveProfile).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(result.current.isPollingForAuth).toBe(false);
    });

    it('keeps polling while the login has no auth token yet', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      mockPost.mockResolvedValueOnce({ data: {} });
      await tick();
      mockPost.mockResolvedValueOnce({ data: null });
      await tick();

      expect(loginCalls()).toHaveLength(2);
      expect(result.current.isPollingForAuth).toBe(true);
      expect(result.current.error).toBeNull();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('keeps polling while Telegram reports the authorization as pending', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen({ level: AccountLevel.Zero });

      await sendDeepLink(successUrl);
      mockMutate.mockRejectedValueOnce(
        new Error('Authorization data from Telegram is still pending'),
      );
      await tick();

      expect(result.current.isPollingForAuth).toBe(true);
      expect(result.current.error).toBeNull();
    });

    it('times out after three unsuccessful attempts', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      mockPost.mockResolvedValue({ data: {} });
      await tick();
      await tick();
      await tick();
      expect(result.current.error).toBeNull();

      await tick();

      expect(loginCalls()).toHaveLength(3);
      expect(result.current.error).toBe(ErrorType.TimeoutError);
      expect(result.current.isPollingForAuth).toBe(false);
    });

    it('sets FetchLoginError and stops polling when the login request fails', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      mockPost.mockRejectedValueOnce(new Error('500'));
      await tick();

      expect(result.current.error).toBe(ErrorType.FetchLoginError);
      expect(result.current.isPollingForAuth).toBe(false);
    });

    it('restarts polling when a second success callback arrives', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      await act(async () => {
        jest.advanceTimersByTime(POLL_MS - 1000);
      });
      await sendDeepLink(successUrl);
      await act(async () => {
        jest.advanceTimersByTime(POLL_MS - 1000);
      });

      // the first interval was cleared, so nothing has fired yet
      expect(loginCalls()).toHaveLength(0);
      expect(result.current.isPollingForAuth).toBe(true);
    });

    it('stops polling when the login is started again', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      expect(result.current.isPollingForAuth).toBe(true);

      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);
      await startLogin(result);

      expect(result.current.isPollingForAuth).toBe(false);
      await tick();
      expect(loginCalls()).toHaveLength(0);
    });

    it('stops polling on unmount', async () => {
      jest.useFakeTimers();
      const { unmount } = await startAndListen();

      await sendDeepLink(successUrl);
      await unmount();
      await act(async () => {
        jest.advanceTimersByTime(POLL_MS * 2);
      });

      expect(loginCalls()).toHaveLength(0);
    });

    it('completes the login only once when two attempts resolve with a token', async () => {
      jest.useFakeTimers();
      await startAndListen();

      await sendDeepLink(successUrl);
      const resolvers: ((value: unknown) => void)[] = [];
      mockPost.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvers.push(resolve);
          }),
      );
      await tick();
      await tick();
      expect(resolvers).toHaveLength(2);

      await act(async () => {
        resolvers[0]({ data: { authToken: 'first' } });
        resolvers[1]({ data: { authToken: 'second' } });
      });

      expect(mockSaveProfile).toHaveBeenCalledTimes(1);
      expect(mockSaveProfile).toHaveBeenCalledWith('first');
      expect(mockReplace).toHaveBeenCalledTimes(1);
    });

    it('skips checks once logged in, and later times out if polled again', async () => {
      jest.useFakeTimers();
      const { result } = await startAndListen();

      await sendDeepLink(successUrl);
      mockPost.mockResolvedValueOnce({ data: { authToken: 'token-3' } });
      await tick();
      expect(loginCalls()).toHaveLength(1);

      await sendDeepLink(successUrl);
      await tick();
      await tick();
      await tick();
      expect(loginCalls()).toHaveLength(1);

      // looks off: an already logged-in session still surfaces a timeout error
      await tick();
      expect(result.current.error).toBe(ErrorType.TimeoutError);
    });
  });

  describe('upgrade flow', () => {
    const startUpgrade = async (options: Parameters<typeof renderTelegramLogin>[0]) => {
      jest.useFakeTimers();
      mockPost.mockResolvedValueOnce({ data: paramsResponse });
      mockCanOpenURL.mockResolvedValueOnce(true);
      mockOpenURL.mockResolvedValueOnce(undefined);
      const rendered = await renderTelegramLogin(options);
      await startLogin(rendered.result);
      await sendDeepLink(successUrl);
      return rendered;
    };

    it('upgrades a level zero account and goes to Primary', async () => {
      mockMutate.mockResolvedValueOnce({
        data: { userLoginUpgradeTelegram: { success: true, errors: [] } },
      });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(mockMutate).toHaveBeenCalledWith({
        variables: { input: { phone, nonce: paramsResponse.nonce } },
      });
      expect(loginCalls()).toHaveLength(0);
      expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
      expect(mockSaveProfile).not.toHaveBeenCalled();
      expect(mockLogLogin).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('Primary');
      expect(result.current.isPollingForAuth).toBe(false);

      await sendDeepLink(successUrl);
      await tick();
      expect(mockMutate).toHaveBeenCalledTimes(1);
    });

    it('upgrades during onboarding and goes to the level one welcome', async () => {
      mockMutate.mockResolvedValueOnce({
        data: { userLoginUpgradeTelegram: { success: true, errors: [] } },
      });
      await startUpgrade({ onboarding: true, level: AccountLevel.One });
      await tick();

      expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('onboarding', {
        screen: 'welcomeLevel1',
        params: { onboarding: true },
      });
    });

    it('uses the first mutation error message when the upgrade fails', async () => {
      mockMutate.mockResolvedValueOnce({
        data: {
          userLoginUpgradeTelegram: {
            success: false,
            errors: [{ message: 'Phone already used', code: 'PHONE_EXISTS' }],
          },
        },
      });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(result.current.error).toBe('Phone already used');
      expect(result.current.isPollingForAuth).toBe(false);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('falls back to FetchLoginError when the failure carries no error', async () => {
      mockMutate.mockResolvedValueOnce({
        data: { userLoginUpgradeTelegram: { success: false, errors: [] } },
      });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(result.current.error).toBe(ErrorType.FetchLoginError);
    });

    it('falls back to FetchLoginError when the mutation returns no data', async () => {
      mockMutate.mockResolvedValueOnce({ data: undefined });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(result.current.error).toBe(ErrorType.FetchLoginError);
    });

    it('falls back to FetchLoginError when the payload is missing', async () => {
      mockMutate.mockResolvedValueOnce({ data: { userLoginUpgradeTelegram: null } });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(result.current.error).toBe(ErrorType.FetchLoginError);
    });

    it('falls back to FetchLoginError when errors are null', async () => {
      mockMutate.mockResolvedValueOnce({
        data: { userLoginUpgradeTelegram: { success: false, errors: null } },
      });
      const { result } = await startUpgrade({ level: AccountLevel.Zero });
      await tick();

      expect(result.current.error).toBe(ErrorType.FetchLoginError);
    });

    it('treats onboarding as off when the argument is omitted', async () => {
      mockPost.mockResolvedValue({ data: { authToken: 't' } });
      await startUpgrade({ level: AccountLevel.One });
      await tick();

      expect(mockMutate).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('Primary');
    });
  });
});
