import type { BlinkInstanceName } from '@app/config/blink-instances';
import { useAppConfig } from '@app/hooks/use-app-config';
import type { LocalAppCheckKey } from '@app/utils/local-app-check';
import { getApp } from '@react-native-firebase/app';
import {
  getToken,
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import { useEffect, useState } from 'react';
import RNConfig from 'react-native-config';

const rnfbProvider = new ReactNativeFirebaseAppCheckProvider();
rnfbProvider.configure({
  android: {
    provider: __DEV__ ? 'debug' : 'playIntegrity',
    debugToken: RNConfig.APP_CHECK_ANDROID_DEBUG_TOKEN,
  },
  apple: {
    provider: __DEV__ ? 'debug' : 'appAttestWithDeviceCheckFallback',
    debugToken: RNConfig.APP_CHECK_IOS_DEBUG_TOKEN,
  },
});

// A promise for both 23, where initializeAppCheck resolves to the instance, and 26+,
// where it returns it directly.
const appCheckInstance = Promise.resolve(
  initializeAppCheck(getApp(), { provider: rnfbProvider, isTokenAutoRefreshEnabled: true }),
);

/**
 * A debug build on the Local instance signs its own App Check tokens with the dev key
 * core's quickstart ships (app/utils/local-app-check.ts), so emulators and simulators
 * pass App Check against the local backend with no Firebase debug token. Both are
 * required inside the __DEV__ branch, which Metro folds away in a release bundle, so
 * a release build carries neither the key nor the signer.
 */
const localAppCheckToken: (() => Promise<string>) | undefined = __DEV__
  ? () => {
      const { signLocalAppCheckToken } =
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('@app/utils/local-app-check') as typeof import('@app/utils/local-app-check');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { keys } = require('../../../dev/vendor/blink-quickstart/dev/config/ory/jwks.json') as {
        keys: LocalAppCheckKey[];
      };
      const [key] = keys;
      if (key === undefined) {
        return Promise.reject(new Error('no key in the quickstart jwks.json'));
      }
      return signLocalAppCheckToken(key);
    }
  : undefined;

let isFetchingToken = false;
const promisesToResolveOnToken: ((value: string | undefined) => void)[] = [];

export const getAppCheckToken = async (
  instanceId?: BlinkInstanceName,
): Promise<string | undefined> => {
  if (instanceId === 'Local' && localAppCheckToken !== undefined) {
    try {
      return await localAppCheckToken();
    } catch (err) {
      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when the local token cannot be signed
      console.log('local App Check token error', err);
      return undefined;
    }
  }

  // If we're already fetching the token, wait for it to be fetched
  if (isFetchingToken) {
    return new Promise((resolve) => {
      promisesToResolveOnToken.push(resolve);
    });
  }

  isFetchingToken = true;

  let token: string | undefined;
  try {
    const result = await getToken(await appCheckInstance);
    token = result.token;
  } catch (err) {
    // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when App Check cannot issue a token
    console.log('getDeviceToken error', err);
  }

  // Resolve all promises that were waiting for the token
  while (promisesToResolveOnToken.length > 0) {
    const resolve = promisesToResolveOnToken.pop();
    resolve?.(token);
  }

  if (isFetchingToken) {
    isFetchingToken = false;
  }

  return token;
};

const useAppCheckToken = ({ skip = false }: { skip?: boolean }): string | undefined => {
  const [token, setToken] = useState<string | undefined>(undefined);
  const { appConfig } = useAppConfig();
  const instanceId = appConfig.blinkInstance.id;

  useEffect(() => {
    if (skip) return;
    (async () => {
      const result = await getAppCheckToken(instanceId);
      setToken(result);
    })();
  }, [skip, instanceId]);

  return token;
};

export default useAppCheckToken;
