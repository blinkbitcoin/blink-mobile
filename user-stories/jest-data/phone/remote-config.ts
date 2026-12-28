// Firebase Remote Config, as the library is on a phone: the values the app ships as defaults,
// over them what a fetch from the app's Firebase console activated, which the phone keeps.
import { never, phone, processOf, strict } from './phone';

// As the Firebase web SDK reads a boolean, which the library follows.
const TRUE = ['1', 'true', 't', 'yes', 'y', 'on'];

type Source = 'remote' | 'default' | 'static';

const valued = (value: string, source: Source) =>
  strict('remote-config value', {
    asBoolean: () => TRUE.includes(value.toLowerCase()),
    asNumber: () => Number(value) || 0,
    asString: () => value,
    getSource: () => source,
  });

const failure = () =>
  Object.assign(
    new Error('[remoteConfig/failure] The fetch failed: the server could not be reached.'),
    {
      code: 'remoteConfig/failure',
    },
  );

/**
 * One instance per start of the app. A key reads as what the console set when a fetch ever
 * activated it, else as the default the app gave, else as the library's empty static value.
 * What an earlier start activated is on the phone, and the instance has it once its first
 * call to the phone answered: until then it knows the defaults only, as the library does.
 */
const instance = () => {
  let defaults: Record<string, unknown> = {};
  let settings = { minimumFetchIntervalMillis: 43_200_000, fetchTimeoutMillis: 60_000 };
  let lastFetchStatus = 'no_fetch_yet';
  let loaded = false;
  const kept = () => phone().remoteConfig;
  const process = processOf();
  return strict('remote-config', {
    get defaultConfig() {
      return defaults;
    },
    set defaultConfig(given: Record<string, unknown>) {
      defaults = { ...given };
    },
    get settings(): typeof settings & { fetchTimeMillis: number } {
      return { ...settings, fetchTimeMillis: settings.fetchTimeoutMillis };
    },
    set settings(given: Partial<typeof settings>) {
      settings = { ...settings, ...given };
    },
    /** When the last fetch landed; with none, Android answers -1 and an iPhone 0. */
    get fetchTimeMillis() {
      const never = phone().platform === 'android' ? -1 : 0;
      return loaded ? (kept().fetchedAt ?? never) : -1;
    },
    get lastFetchStatus() {
      return lastFetchStatus;
    },
    getValue: (key: string) => {
      const activated = loaded ? kept().activated.get(key) : undefined;
      if (activated !== undefined) return valued(activated, 'remote');
      return key in defaults ? valued(`${defaults[key]}`, 'default') : valued('', 'static');
    },
    ensureInitialized: async () => {
      loaded = true;
    },
    /** Brings the console's values to the phone; true when that changed what is activated. */
    fetchAndActivate: async (): Promise<boolean> => {
      if (!process.alive()) return never();
      loaded = true;
      if (!phone().online) {
        lastFetchStatus = 'failure';
        throw failure();
      }
      const fetched = new Map(Object.entries(kept().console));
      const before = JSON.stringify([...kept().activated]);
      kept().activated = fetched;
      kept().fetchedAt = Date.now();
      lastFetchStatus = 'success';
      return JSON.stringify([...fetched]) !== before;
    },
  });
};

/** The library's modular API over the one instance of this start of the app. */
export const remoteConfig = () => {
  const config = instance();
  type Config = typeof config;
  const getRemoteConfig = () => config;
  return strict('@react-native-firebase/remote-config', {
    __esModule: true,
    default: getRemoteConfig,
    getRemoteConfig,
    getValue: (given: Config, key: string) => given.getValue(key),
    ensureInitialized: (given: Config) => given.ensureInitialized(),
    fetchAndActivate: (given: Config) => given.fetchAndActivate(),
  });
};
