import { useCreateDeviceAccount } from '@app/screens/get-started-screen/use-create-device-account';
import { act, renderHook } from '@testing-library/react-native';
import * as Keychain from 'react-native-keychain';

const mockReplace = jest.fn();
const mockSaveProfile = jest.fn();
const mockLogLogin = jest.fn();
const mockLogAttempt = jest.fn();
const mockLogCreated = jest.fn();
const mockLogFailure = jest.fn();
const mockReportError = jest.fn();
const mockGenerateSecureRandom = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ replace: mockReplace }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { authUrl: 'https://auth.example.test' } },
  }),
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));

jest.mock('@app/utils/analytics', () => ({
  logAttemptCreateDeviceAccount: () => mockLogAttempt(),
  logCreatedDeviceAccount: () => mockLogCreated(),
  logCreateDeviceAccountFailure: () => mockLogFailure(),
}));

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', {
    __esModule: true,
    default: () => ({ logLogin: (...args: unknown[]) => mockLogLogin(...args) }),
  }),
);

jest.mock('react-native-securerandom', () => ({
  generateSecureRandom: (length: number) => mockGenerateSecureRandom(length),
}));

const mockedKeychain = jest.mocked(Keychain);
const mockFetch = jest.fn();

const basicAuth = (username: string, password: string) =>
  `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;

const jsonResponse = (body: unknown) => ({ json: () => Promise.resolve(body) });

const bytes = (fill: number) => new Uint8Array(16).fill(fill);

describe('useCreateDeviceAccount', () => {
  const originalFetch = global.fetch;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = mockFetch as unknown as typeof fetch;
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSaveProfile.mockResolvedValue(undefined);
    mockedKeychain.getInternetCredentials.mockResolvedValue(false);
    mockedKeychain.setInternetCredentials.mockResolvedValue({
      service: 'device-account',
      storage: 'keychain',
    } as never);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    consoleErrorSpy.mockRestore();
  });

  it('starts idle with no error', async () => {
    const { result } = await renderHook(() => useCreateDeviceAccount());

    expect(result.current.loading).toBe(false);
    expect(result.current.hasError).toBe(false);
  });

  it('logs in with the stored device credentials and goes to the home screen', async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'stored-user',
      password: 'stored-pass',
    } as never);
    mockFetch.mockResolvedValue(jsonResponse({ result: 'session-token' }));
    const onClose = jest.fn();
    const { result } = await renderHook(() => useCreateDeviceAccount());

    await act(async () => {
      await result.current.createDeviceAccountAndLogin('app-check-token', onClose);
    });

    expect(mockedKeychain.getInternetCredentials).toHaveBeenCalledWith('device-account');
    expect(mockedKeychain.setInternetCredentials).not.toHaveBeenCalled();
    expect(mockGenerateSecureRandom).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith('https://auth.example.test/auth/create/device-account', {
      method: 'POST',
      headers: {
        Authorization: basicAuth('stored-user', 'stored-pass'),
        Appcheck: 'app-check-token',
      },
    });
    expect(mockLogAttempt).toHaveBeenCalledTimes(1);
    expect(mockLogCreated).toHaveBeenCalledTimes(1);
    expect(mockLogLogin).toHaveBeenCalledWith({ method: 'device' });
    expect(mockSaveProfile).toHaveBeenCalledWith('session-token');
    expect(mockReplace).toHaveBeenCalledWith('Primary');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockLogFailure).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    expect(result.current.hasError).toBe(false);
  });

  it('creates and saves random credentials when none are stored', async () => {
    mockGenerateSecureRandom.mockResolvedValueOnce(bytes(0x11)).mockResolvedValueOnce(bytes(0x22));
    mockFetch.mockResolvedValue(jsonResponse({ result: 'session-token' }));
    const { result } = await renderHook(() => useCreateDeviceAccount());

    await act(async () => {
      await result.current.createDeviceAccountAndLogin('app-check-token');
    });

    // uuid v4 stamps the version and variant bits onto the 16 random bytes.
    const username = '11111111-1111-4111-9111-111111111111';
    const password = '22222222-2222-4222-a222-222222222222';
    expect(mockGenerateSecureRandom).toHaveBeenNthCalledWith(1, 16);
    expect(mockGenerateSecureRandom).toHaveBeenNthCalledWith(2, 16);
    expect(mockedKeychain.setInternetCredentials).toHaveBeenCalledWith(
      'device-account',
      username,
      password,
    );
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe(basicAuth(username, password));
    expect(mockReplace).toHaveBeenCalledWith('Primary');
  });

  it("sends the literal string 'undefined' when there is no App Check token", async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'u',
      password: 'p',
    } as never);
    mockFetch.mockResolvedValue(jsonResponse({ result: 'session-token' }));
    const { result } = await renderHook(() => useCreateDeviceAccount());

    await act(async () => {
      await result.current.createDeviceAccountAndLogin('');
    });

    expect(mockFetch.mock.calls[0][1].headers.Appcheck).toBe('undefined');
  });

  it('reports loading while the request is in flight', async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'u',
      password: 'p',
    } as never);
    let respond!: (value: unknown) => void;
    mockFetch.mockReturnValue(
      new Promise((resolve) => {
        respond = resolve;
      }),
    );
    const { result } = await renderHook(() => useCreateDeviceAccount());

    let call!: Promise<void>;
    await act(async () => {
      call = result.current.createDeviceAccountAndLogin('token');
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      respond(jsonResponse({ result: 'session-token' }));
      await call;
    });
    expect(result.current.loading).toBe(false);
  });

  it('fails without logging in when the response has no session token', async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'u',
      password: 'p',
    } as never);
    mockFetch.mockResolvedValue(jsonResponse({ error: 'nope' }));
    const onClose = jest.fn();
    const { result } = await renderHook(() => useCreateDeviceAccount());

    let thrown: unknown;
    await act(async () => {
      thrown = await result.current
        .createDeviceAccountAndLogin('token', onClose)
        .catch((err: unknown) => err);
    });

    expect(thrown).toEqual(new Error('Missing session token'));
    expect(mockLogAttempt).toHaveBeenCalledTimes(1);
    expect(mockLogCreated).not.toHaveBeenCalled();
    expect(mockLogFailure).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith('create-device-account', thrown);
    expect(consoleErrorSpy).toHaveBeenCalledWith('Device account creation error:', thrown);
    expect(mockSaveProfile).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.hasError).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it('fails before calling the server when the new credentials cannot be saved', async () => {
    mockGenerateSecureRandom.mockResolvedValue(bytes(0x33));
    mockedKeychain.setInternetCredentials.mockResolvedValue(false);
    const { result } = await renderHook(() => useCreateDeviceAccount());

    let thrown: unknown;
    await act(async () => {
      thrown = await result.current
        .createDeviceAccountAndLogin('token')
        .catch((err: unknown) => err);
    });

    expect(thrown).toEqual(new Error('Failed to save credentials'));
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockLogAttempt).not.toHaveBeenCalled();
    expect(mockLogFailure).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith('create-device-account', thrown);
    expect(result.current.hasError).toBe(true);
  });

  it('rethrows a network failure and flags the error', async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'u',
      password: 'p',
    } as never);
    const networkError = new TypeError('Network request failed');
    mockFetch.mockRejectedValue(networkError);
    const { result } = await renderHook(() => useCreateDeviceAccount());

    await act(async () => {
      await expect(result.current.createDeviceAccountAndLogin('token')).rejects.toBe(networkError);
    });

    expect(mockReportError).toHaveBeenCalledWith('create-device-account', networkError);
    expect(result.current.hasError).toBe(true);
  });

  it('clears the error on resetError and on the next attempt', async () => {
    mockedKeychain.getInternetCredentials.mockResolvedValue({
      username: 'u',
      password: 'p',
    } as never);
    mockFetch.mockResolvedValue(jsonResponse({}));
    const { result } = await renderHook(() => useCreateDeviceAccount());

    await act(async () => {
      await result.current.createDeviceAccountAndLogin('token').catch(() => {});
    });
    expect(result.current.hasError).toBe(true);

    await act(() => {
      result.current.resetError();
    });
    expect(result.current.hasError).toBe(false);

    await act(async () => {
      await result.current.createDeviceAccountAndLogin('token').catch(() => {});
    });
    expect(result.current.hasError).toBe(true);

    mockFetch.mockResolvedValue(jsonResponse({ result: 'session-token' }));
    await act(async () => {
      await result.current.createDeviceAccountAndLogin('token');
    });
    expect(result.current.hasError).toBe(false);
  });
});
