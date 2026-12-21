import { act, renderHook } from '@testing-library/react-native';

const mockApp = { name: '[DEFAULT]' };
const mockAppCheck = { app: mockApp };
const mockConfigure = jest.fn();
const mockInitializeAppCheck = jest.fn((..._args: unknown[]) => mockAppCheck);
const mockGetToken = jest.fn();

jest.mock('@react-native-firebase/app', () => ({ getApp: () => mockApp }));

jest.mock('@react-native-firebase/app-check', () => ({
  __esModule: true,
  ReactNativeFirebaseAppCheckProvider: jest.fn(() => ({ configure: mockConfigure })),
  initializeAppCheck: (...args: unknown[]) => mockInitializeAppCheck(...args),
  getToken: (...args: unknown[]) => mockGetToken(...args),
}));

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: {
    APP_CHECK_ANDROID_DEBUG_TOKEN: 'android-debug-token',
    APP_CHECK_IOS_DEBUG_TOKEN: 'ios-debug-token',
  },
}));

let mockInstanceId = 'Main';
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { id: mockInstanceId } } }),
}));

const mockSignLocalAppCheckToken = jest.fn();
jest.mock('@app/utils/local-app-check', () => ({
  signLocalAppCheckToken: (key: unknown) => mockSignLocalAppCheckToken(key),
}));

type DeviceTokenModule = typeof import('@app/screens/get-started-screen/use-device-token');

// Required here rather than imported, because the module calls App Check on load and
// the mocks above must exist first. It shares React with the test renderer, which an
// isolated copy would not, so the hook tests use this one.
const { default: useAppCheckToken, getAppCheckToken }: DeviceTokenModule = jest.requireActual(
  '@app/screens/get-started-screen/use-device-token',
);

const loadModule = (isDev: boolean): DeviceTokenModule => {
  const globals = globalThis as unknown as { __DEV__: boolean };
  const previous = globals.__DEV__;
  globals.__DEV__ = isDev;
  let loaded: DeviceTokenModule | undefined;
  try {
    jest.isolateModules(() => {
      loaded = jest.requireActual<DeviceTokenModule>(
        '@app/screens/get-started-screen/use-device-token',
      );
    });
  } finally {
    globals.__DEV__ = previous;
  }
  return loaded as DeviceTokenModule;
};

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('use-device-token', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInstanceId = 'Main';
  });

  describe('the Local instance', () => {
    it("signs its own token with core's dev key in a debug build, and never asks Firebase", async () => {
      mockSignLocalAppCheckToken.mockResolvedValueOnce('local-token');

      await expect(getAppCheckToken('Local')).resolves.toBe('local-token');
      expect(mockSignLocalAppCheckToken).toHaveBeenCalledWith(
        expect.objectContaining({ kid: '1b97b221-ca08-4eb2-9d09-a5770fcceb37', kty: 'RSA' }),
      );
      expect(mockGetToken).not.toHaveBeenCalled();
    });

    it('logs and returns undefined when the local token cannot be signed', async () => {
      const error = new Error('no subtle');
      mockSignLocalAppCheckToken.mockRejectedValueOnce(error);
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      await expect(getAppCheckToken('Local')).resolves.toBeUndefined();
      expect(logSpy).toHaveBeenCalledWith('local App Check token error', error);

      logSpy.mockRestore();
    });

    it('asks Firebase for every other instance', async () => {
      mockGetToken.mockResolvedValueOnce({ token: 'firebase-token' });

      await expect(getAppCheckToken('Staging')).resolves.toBe('firebase-token');
      expect(mockSignLocalAppCheckToken).not.toHaveBeenCalled();
    });

    it('has no dev key in a release build: Local asks Firebase too', async () => {
      const release = loadModule(false);
      mockGetToken.mockResolvedValueOnce({ token: 'firebase-token' });

      await expect(release.getAppCheckToken('Local')).resolves.toBe('firebase-token');
      expect(mockSignLocalAppCheckToken).not.toHaveBeenCalled();
    });

    it("the hook asks for the selected instance's token", async () => {
      mockInstanceId = 'Local';
      mockSignLocalAppCheckToken.mockResolvedValueOnce('local-token');

      const { result } = await renderHook(() => useAppCheckToken({}));
      await act(async () => {});

      expect(result.current).toBe('local-token');
      expect(mockGetToken).not.toHaveBeenCalled();
    });
  });

  describe('App Check setup on import', () => {
    it('configures debug providers with the debug tokens in development', () => {
      loadModule(true);

      expect(mockConfigure).toHaveBeenCalledWith({
        android: { provider: 'debug', debugToken: 'android-debug-token' },
        apple: { provider: 'debug', debugToken: 'ios-debug-token' },
      });
      expect(mockInitializeAppCheck).toHaveBeenCalledWith(mockApp, {
        provider: { configure: mockConfigure },
        isTokenAutoRefreshEnabled: true,
      });
    });

    it('configures Play Integrity and App Attest providers in production', () => {
      loadModule(false);

      expect(mockConfigure).toHaveBeenCalledWith({
        android: { provider: 'playIntegrity', debugToken: 'android-debug-token' },
        apple: {
          provider: 'appAttestWithDeviceCheckFallback',
          debugToken: 'ios-debug-token',
        },
      });
      expect(mockInitializeAppCheck).toHaveBeenCalledTimes(1);
    });
  });

  describe('getAppCheckToken', () => {
    it('returns the token App Check gives', async () => {
      mockGetToken.mockResolvedValueOnce({ token: 'app-check-token' });

      await expect(getAppCheckToken()).resolves.toBe('app-check-token');
      expect(mockGetToken).toHaveBeenCalledTimes(1);
      expect(mockGetToken).toHaveBeenCalledWith(mockAppCheck);
    });

    it('logs the error and returns undefined when App Check fails', async () => {
      const error = new Error('app check down');
      mockGetToken.mockRejectedValueOnce(error);
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      await expect(getAppCheckToken()).resolves.toBeUndefined();
      expect(logSpy).toHaveBeenCalledWith('getDeviceToken error', error);

      logSpy.mockRestore();
    });

    it('shares one in-flight request between concurrent callers', async () => {
      const pending = deferred<{ token: string }>();
      mockGetToken.mockReturnValueOnce(pending.promise);

      const first = getAppCheckToken();
      const second = getAppCheckToken();
      const third = getAppCheckToken();
      pending.resolve({ token: 'shared-token' });

      await expect(Promise.all([first, second, third])).resolves.toEqual([
        'shared-token',
        'shared-token',
        'shared-token',
      ]);
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it('hands waiting callers undefined when the shared request fails', async () => {
      const pending = deferred<{ token: string }>();
      mockGetToken.mockReturnValueOnce(pending.promise);
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      const first = getAppCheckToken();
      const second = getAppCheckToken();
      pending.reject(new Error('boom'));

      await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
      logSpy.mockRestore();
    });

    it('fetches a fresh token once the previous request has finished', async () => {
      mockGetToken
        .mockResolvedValueOnce({ token: 'first-token' })
        .mockResolvedValueOnce({ token: 'second-token' });

      await expect(getAppCheckToken()).resolves.toBe('first-token');
      await expect(getAppCheckToken()).resolves.toBe('second-token');
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });
  });

  describe('useAppCheckToken', () => {
    it('starts undefined, then holds the fetched token', async () => {
      // Held open until after the first assertion: v14's async renderHook flushes
      // effects and settled promises before it returns.
      let resolveToken: (value: { token: string }) => void = () => {};
      mockGetToken.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveToken = resolve;
        }),
      );

      const { result } = await renderHook(() => useAppCheckToken({}));
      expect(result.current).toBeUndefined();

      await act(async () => {
        resolveToken({ token: 'hook-token' });
      });

      expect(result.current).toBe('hook-token');
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it('does not fetch a token while skipped', async () => {
      const { result } = await renderHook(() => useAppCheckToken({ skip: true }));
      await act(async () => {});

      expect(result.current).toBeUndefined();
      expect(mockGetToken).not.toHaveBeenCalled();
    });

    it('fetches the token once skip turns off', async () => {
      mockGetToken.mockResolvedValueOnce({ token: 'late-token' });

      const { result, rerender } = await renderHook(
        ({ skip }: { skip: boolean }) => useAppCheckToken({ skip }),
        { initialProps: { skip: true } },
      );
      await act(async () => {});
      expect(mockGetToken).not.toHaveBeenCalled();

      await rerender({ skip: false });
      await act(async () => {});

      expect(result.current).toBe('late-token');
    });
  });
});
