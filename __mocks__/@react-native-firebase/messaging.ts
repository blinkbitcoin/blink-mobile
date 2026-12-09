// The modular API over one shared instance, plus the AuthorizationStatus values the app
// compares against (the real enum's).
const messaging = {
  requestPermission: jest.fn(() => Promise.resolve()),
  hasPermission: jest.fn(() => Promise.resolve(1)),
  getToken: jest.fn(() => Promise.resolve('mocked_token')),
  getInitialNotification: jest.fn(() => Promise.resolve(null)),
  onMessage: jest.fn(() => () => {}),
  onNotificationOpenedApp: jest.fn(() => () => {}),
  onTokenRefresh: jest.fn(() => () => {}),
  setBackgroundMessageHandler: jest.fn(),
};

type Messaging = typeof messaging;

export const AuthorizationStatus = {
  NOT_DETERMINED: -1,
  DENIED: 0,
  AUTHORIZED: 1,
  PROVISIONAL: 2,
  EPHEMERAL: 3,
} as const;

export const getMessaging = () => messaging;
export const requestPermission = (instance: Messaging) => instance.requestPermission();
export const hasPermission = (instance: Messaging) => instance.hasPermission();
export const getToken = (instance: Messaging) => instance.getToken();
export const getInitialNotification = (instance: Messaging) => instance.getInitialNotification();
export const onMessage = (instance: Messaging, listener: unknown) =>
  (instance.onMessage as (listener: unknown) => () => void)(listener);
export const onNotificationOpenedApp = (instance: Messaging, listener: unknown) =>
  (instance.onNotificationOpenedApp as (listener: unknown) => () => void)(listener);
export const onTokenRefresh = (instance: Messaging, listener: unknown) =>
  (instance.onTokenRefresh as (listener: unknown) => () => void)(listener);
export const setBackgroundMessageHandler = (instance: Messaging, handler: unknown) =>
  (instance.setBackgroundMessageHandler as (handler: unknown) => void)(handler);

export default Object.assign(getMessaging, { AuthorizationStatus });
