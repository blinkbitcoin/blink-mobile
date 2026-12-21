// The modular API over one shared instance.
const remoteConfig = {
  fetchAndActivate: jest.fn(() => Promise.resolve(true)),
  ensureInitialized: jest.fn(() => Promise.resolve()),

  getValue: jest.fn((key) => ({
    getSource: () => 'remote',
    asBoolean: () => {
      if (key === 'deviceAccountEnabledRestAuth') return false;
      return false;
    },
    asNumber: () => {
      if (key === 'balanceLimitToTriggerUpgradeModal') return 2100;
      return 0;
    },
    asString: () => {
      if (key === 'feedbackEmailAddress') return 'feedback@blink.sv';
      return '';
    },
  })),

  // Assigned by the app; settings start at the SDK's defaults.
  defaultConfig: {} as Record<string, unknown>,
  settings: { minimumFetchIntervalMillis: 43_200_000, fetchTimeoutMillis: 60_000 },
};

type RemoteConfig = typeof remoteConfig;

export const getRemoteConfig = () => remoteConfig;
export const fetchAndActivate = (instance: RemoteConfig) => instance.fetchAndActivate();
export const ensureInitialized = (instance: RemoteConfig) => instance.ensureInitialized();
export const getValue = (instance: RemoteConfig, key: string) => instance.getValue(key);

export default getRemoteConfig;
