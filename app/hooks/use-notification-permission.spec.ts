import { useNotificationPermission } from '@app/hooks/use-notification-permission';
import { renderHook } from '@testing-library/react-native';

const mockRequestNotificationPermission = jest.fn();
const mockAddDeviceToken = jest.fn();
jest.mock('@app/utils/notifications', () => ({
  requestNotificationPermission: () => mockRequestNotificationPermission(),
  addDeviceToken: (...args: readonly Record<string, unknown>[]) => mockAddDeviceToken(...args),
}));

const mockUseIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

const mockUseIsFocused = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockUseIsFocused(),
}));

const mockClient = { link: 'mock-client' };
jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => mockClient,
}));

jest.mock('@react-native-firebase/messaging', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getMessaging', {
    __esModule: true,
    default: {
      AuthorizationStatus: {
        AUTHORIZED: 1,
        PROVISIONAL: 3,
        DENIED: 0,
        NOT_DETERMINED: -1,
      },
    },
  }),
);

describe('useNotificationPermission', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockUseIsFocused.mockReturnValue(true);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('does not prompt when not authed', async () => {
    mockUseIsAuthed.mockReturnValue(false);

    await renderHook(() => useNotificationPermission());

    jest.advanceTimersByTime(6000);

    expect(mockRequestNotificationPermission).not.toHaveBeenCalled();
  });

  it('does not prompt when not focused', async () => {
    mockUseIsFocused.mockReturnValue(false);

    await renderHook(() => useNotificationPermission());

    jest.advanceTimersByTime(6000);

    expect(mockRequestNotificationPermission).not.toHaveBeenCalled();
  });

  it('requests permission after 5 second delay when authed and focused', async () => {
    mockRequestNotificationPermission.mockResolvedValue(1);
    mockAddDeviceToken.mockResolvedValue(undefined);

    await renderHook(() => useNotificationPermission());

    expect(mockRequestNotificationPermission).not.toHaveBeenCalled();

    jest.advanceTimersByTime(5000);

    await Promise.resolve();

    expect(mockRequestNotificationPermission).toHaveBeenCalledTimes(1);
  });

  it('adds device token when permission is authorized', async () => {
    mockRequestNotificationPermission.mockResolvedValue(1);
    mockAddDeviceToken.mockResolvedValue(undefined);

    await renderHook(() => useNotificationPermission());

    jest.advanceTimersByTime(5000);

    await Promise.resolve();
    await Promise.resolve();

    expect(mockAddDeviceToken).toHaveBeenCalledWith(mockClient);
  });

  it('adds device token when permission is provisional', async () => {
    mockRequestNotificationPermission.mockResolvedValue(3);
    mockAddDeviceToken.mockResolvedValue(undefined);

    await renderHook(() => useNotificationPermission());

    jest.advanceTimersByTime(5000);

    await Promise.resolve();
    await Promise.resolve();

    expect(mockAddDeviceToken).toHaveBeenCalledWith(mockClient);
  });

  it('does not add device token when permission is denied', async () => {
    mockRequestNotificationPermission.mockResolvedValue(0);

    await renderHook(() => useNotificationPermission());

    jest.advanceTimersByTime(5000);

    await Promise.resolve();
    await Promise.resolve();

    expect(mockAddDeviceToken).not.toHaveBeenCalled();
  });

  it('clears timeout on unmount', async () => {
    const { unmount } = await renderHook(() => useNotificationPermission());

    await unmount();

    jest.advanceTimersByTime(6000);

    expect(mockRequestNotificationPermission).not.toHaveBeenCalled();
  });
});
