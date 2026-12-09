// The modular API over one shared instance.
const remoteConfig = {
  fetchAndActivate: jest.fn(() => Promise.resolve(true)),

  getValue: jest.fn((key) => ({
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

  setDefaults: jest.fn(),
  setConfigSettings: jest.fn(),
};

type RemoteConfig = typeof remoteConfig;

export const getRemoteConfig = () => remoteConfig;
export const fetchAndActivate = (instance: RemoteConfig) => instance.fetchAndActivate();
export const getValue = (instance: RemoteConfig, key: string) => instance.getValue(key);
export const setDefaults = (instance: RemoteConfig, defaults: unknown) =>
  instance.setDefaults(defaults);
export const setConfigSettings = (instance: RemoteConfig, settings: unknown) =>
  instance.setConfigSettings(settings);

export default getRemoteConfig;
