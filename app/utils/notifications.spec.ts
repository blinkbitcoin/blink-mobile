import { DeviceNotificationTokenCreateDocument } from '@app/graphql/generated';
import {
  addDeviceToken,
  hasNotificationPermission,
  requestNotificationPermission,
} from '@app/utils/notifications';
// biome-ignore lint/correctness/useReactNativePlatformComponents: the spec stubs PermissionsAndroid to cover the module's Android branch
import { PermissionsAndroid, Platform } from 'react-native';

const mockGetToken = jest.fn();
const mockHasPermission = jest.fn();
const mockRequestPermission = jest.fn();

jest.mock('@react-native-firebase/messaging', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced(
    'getMessaging',
    (() => {
      const messaging = () => ({
        getToken: () => mockGetToken(),
        hasPermission: () => mockHasPermission(),
        requestPermission: () => mockRequestPermission(),
      });
      messaging.AuthorizationStatus = {
        NOT_DETERMINED: -1,
        DENIED: 0,
        AUTHORIZED: 1,
        PROVISIONAL: 2,
        EPHEMERAL: 3,
      };
      return { __esModule: true, default: messaging };
    })(),
  ),
);

const mockLog = jest.fn();
const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: Error[]) => mockRecordError(...args),
  })),
);

const loadFreshNotificationsModule = () => {
  let mod: typeof import('@app/utils/notifications') | undefined;
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- a fresh module instance (reset module-level state) needs require inside isolateModules
    mod = require('@app/utils/notifications');
  });
  if (!mod) throw new Error('@app/utils/notifications failed to load');
  return mod;
};

describe('addDeviceToken error reporting', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('uploads the FCM token via the mutation', async () => {
    mockGetToken.mockResolvedValue('device-token');
    const client = { mutate: jest.fn().mockResolvedValue({}) };

    await addDeviceToken(client as never);

    expect(client.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { input: { deviceToken: 'device-token' } } }),
    );
  });

  it('downgrades FCM token timeouts to a breadcrumb', async () => {
    mockGetToken.mockRejectedValue(new Error('java.io.IOException: TIMEOUT'));
    const client = { mutate: jest.fn() };

    await addDeviceToken(client as never);

    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('[transient]'));
    expect(client.mutate).not.toHaveBeenCalled();
  });

  it('records unexpected upload failures once per session', async () => {
    const fresh = loadFreshNotificationsModule();
    mockGetToken.mockResolvedValue('device-token');
    const client = {
      mutate: jest.fn().mockRejectedValue(new Error('GraphQL validation failed')),
    };

    await fresh.addDeviceToken(client as never);
    await fresh.addDeviceToken(client as never);

    expect(mockRecordError).toHaveBeenCalledTimes(1);
    expect(mockRecordError.mock.calls[0][0].message).toBe('GraphQL validation failed');
  });
});

describe('addDeviceToken', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('sends the device token through the deviceNotificationTokenCreate mutation', async () => {
    mockGetToken.mockResolvedValue('fcm-token');
    const client = { mutate: jest.fn().mockResolvedValue({}) };

    await addDeviceToken(client as never);

    expect(client.mutate).toHaveBeenCalledWith({
      mutation: DeviceNotificationTokenCreateDocument,
      variables: { input: { deviceToken: 'fcm-token' } },
    });
  });

  it('ignores a second call while the first upload is still in flight', async () => {
    let resolveToken: (token: string) => void = () => undefined;
    mockGetToken.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveToken = resolve;
      }),
    );
    const client = { mutate: jest.fn().mockResolvedValue({}) };

    const first = addDeviceToken(client as never);
    await addDeviceToken(client as never);
    expect(mockGetToken).toHaveBeenCalledTimes(1);

    resolveToken('fcm-token');
    await first;
    expect(client.mutate).toHaveBeenCalledTimes(1);
  });

  it('accepts a new upload once the previous one has finished', async () => {
    mockGetToken.mockResolvedValue('fcm-token');
    const client = { mutate: jest.fn().mockResolvedValue({}) };

    await addDeviceToken(client as never);
    await addDeviceToken(client as never);

    expect(client.mutate).toHaveBeenCalledTimes(2);
  });

  it('logs the failure to the console and resolves instead of throwing', async () => {
    const failure = new Error('network down');
    mockGetToken.mockResolvedValue('fcm-token');
    const client = { mutate: jest.fn().mockRejectedValue(failure) };

    await expect(addDeviceToken(client as never)).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith(failure, 'impossible to upload device token');
  });

  it('accepts a new upload after a failed one', async () => {
    mockGetToken.mockRejectedValueOnce(new Error('no token')).mockResolvedValue('t');
    const client = { mutate: jest.fn().mockResolvedValue({}) };

    await addDeviceToken(client as never);
    await addDeviceToken(client as never);

    expect(client.mutate).toHaveBeenCalledTimes(1);
  });
});

describe('requestNotificationPermission', () => {
  it('asks Firebase messaging for permission and returns its answer', async () => {
    mockRequestPermission.mockResolvedValue(1);

    await expect(requestNotificationPermission()).resolves.toBe(1);
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });
});

describe('hasNotificationPermission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('on iOS', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'ios');
    });

    it.each([
      ['authorized', 1, true],
      ['provisional', 2, true],
      ['denied', 0, false],
      ['not determined', -1, false],
      ['ephemeral', 3, false],
    ])('answers %s status with %s -> %s', async (_label, status, expected) => {
      mockHasPermission.mockResolvedValue(status);

      await expect(hasNotificationPermission()).resolves.toBe(expected);
    });

    it('does not ask Android for the permission', async () => {
      const requestSpy = jest.spyOn(PermissionsAndroid, 'request');
      mockHasPermission.mockResolvedValue(1);

      await hasNotificationPermission();

      expect(requestSpy).not.toHaveBeenCalled();
    });
  });

  describe('on Android', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });

    it('requests POST_NOTIFICATIONS and returns true when granted', async () => {
      const requestSpy = jest
        .spyOn(PermissionsAndroid, 'request')
        .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

      await expect(hasNotificationPermission()).resolves.toBe(true);
      expect(requestSpy).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      expect(mockHasPermission).not.toHaveBeenCalled();
    });

    it.each([PermissionsAndroid.RESULTS.DENIED, PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN])(
      'returns false when the request answers %s',
      async (result) => {
        jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(result);

        await expect(hasNotificationPermission()).resolves.toBe(false);
      },
    );
  });

  it('returns false on any other platform without asking', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const requestSpy = jest.spyOn(PermissionsAndroid, 'request');

    await expect(hasNotificationPermission()).resolves.toBe(false);
    expect(mockHasPermission).not.toHaveBeenCalled();
    expect(requestSpy).not.toHaveBeenCalled();
  });
});
