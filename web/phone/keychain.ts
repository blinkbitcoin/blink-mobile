// react-native-keychain: the app's own logins by service, and those of web servers beside them.
import { store } from './phone.ts';

const s = store('keychain');
/** Logins of web servers are kept under names no service of the app has. */
const SERVER = 'server:';
export const ACCESSIBLE = {
  WHEN_UNLOCKED: 'AccessibleWhenUnlocked',
  AFTER_FIRST_UNLOCK: 'AccessibleAfterFirstUnlock',
  ALWAYS: 'AccessibleAlways',
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'AccessibleWhenPasscodeSetThisDeviceOnly',
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
};
type Options = { service?: string } | string | undefined;
const of = (o: Options) => (typeof o === 'string' ? o : o?.service) ?? 'default';
const read = (key: string, service: string) => {
  const v = s.get(key);
  return v ? { service, storage: 'keychain', ...JSON.parse(v) } : false;
};
export const setGenericPassword = async (username: string, password: string, o?: Options) => {
  s.set(of(o), JSON.stringify({ username, password }));
  return { service: of(o), storage: 'keychain' };
};
export const getGenericPassword = async (o?: Options) => read(of(o), of(o));
export const hasGenericPassword = async (o?: Options) => s.get(of(o)) !== null;
export const resetGenericPassword = async (o?: Options) => {
  s.delete(of(o));
  return true;
};
export const setInternetCredentials = async (
  server: string,
  username: string,
  password: string,
) => {
  s.set(`${SERVER}${server}`, JSON.stringify({ username, password }));
  return { service: server, storage: 'keychain' };
};
export const getInternetCredentials = async (server: string) => read(`${SERVER}${server}`, server);
export const hasInternetCredentials = async (server: string) =>
  s.get(`${SERVER}${server}`) !== null;
export const resetInternetCredentials = async (server: string | { server: string }) =>
  s.delete(`${SERVER}${typeof server === 'string' ? server : server.server}`);
export const getAllGenericPasswordServices = async () =>
  s.keys().filter((key) => !key.startsWith(SERVER));
