export const AuthorizationStatus = {
  NOT_DETERMINED: -1,
  DENIED: 0,
  AUTHORIZED: 1,
  PROVISIONAL: 2,
  EPHEMERAL: 3,
};
const messaging = {};
const quiet = () => () => {};
export const getMessaging = () => messaging;
export const requestPermission = async () => 1;
export const hasPermission = async () => 1;
export const getToken = async () => 'browser';
export const getInitialNotification = async () => null;
export const onMessage = quiet,
  onNotificationOpenedApp = quiet,
  onTokenRefresh = quiet;
export const setBackgroundMessageHandler = () => {};
export default Object.assign(getMessaging, { AuthorizationStatus });
