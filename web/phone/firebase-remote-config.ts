// Firebase Remote Config as a phone that fetched it has it: the defaults the app ships, and
// over them what the console sets that stories count on.
const CONSOLE: Readonly<Record<string, string>> = {
  nonCustodialEnabled: 'true',
  feedbackEmailAddress: 'feedback@blinkbtc.com',
};
const TRUE = ['1', 'true', 't', 'yes', 'y', 'on'];

type Config = {
  defaultConfig: Record<string, unknown>;
  settings: object;
  lastFetchStatus: string;
  fetchTimeMillis: number;
};
const config: Config = {
  defaultConfig: {},
  settings: {},
  lastFetchStatus: 'no_fetch_yet',
  fetchTimeMillis: -1,
};

const sourceOf = (key: string): 'remote' | 'default' | 'static' => {
  if (config.lastFetchStatus === 'success' && key in CONSOLE) return 'remote';
  return key in config.defaultConfig ? 'default' : 'static';
};
const textOf = (key: string): string => {
  const source = sourceOf(key);
  if (source === 'remote') return CONSOLE[key] as string;
  return source === 'default' ? String(config.defaultConfig[key]) : '';
};

export const getRemoteConfig = () => config;
export const getValue = (_config: Config, key: string) => ({
  asBoolean: () => TRUE.includes(textOf(key).toLowerCase()),
  asNumber: () => Number(textOf(key)) || 0,
  asString: () => textOf(key),
  getSource: () => sourceOf(key),
});
export const ensureInitialized = async () => {};
export const fetchAndActivate = async () => {
  config.lastFetchStatus = 'success';
  config.fetchTimeMillis = Date.now();
  return true;
};
export default getRemoteConfig;
