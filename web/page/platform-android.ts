import { Platform as Web } from 'react-native-web';

/** An Android 16 phone, as far as the app can ask. */
export const Platform = {
  ...Web,
  OS: 'android' as const,
  Version: 36,
  isTesting: false,
  isTV: false,
  constants: {
    Version: 36,
    Release: '16',
    Model: 'web',
    Brand: 'web',
    reactNativeVersion: { major: 0, minor: 88, patch: 2 },
  },
  select: <T>(spec: Record<string, T>): T | undefined =>
    'android' in spec ? spec.android : 'native' in spec ? spec.native : spec.default,
};
export default Platform;
