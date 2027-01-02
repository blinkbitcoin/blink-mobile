import { getDevScenario } from '@app/config/dev-scenario';
import { useAppConfig, useSaveSessionProfile } from '@app/hooks';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  logAttemptCreateDeviceAccount,
  logCreateDeviceAccountFailure,
  logCreatedDeviceAccount,
} from '@app/utils/analytics';
import { reportError } from '@app/utils/error-logging';
import { generateSecureRandomUUID } from '@app/utils/uuid';
import { getAnalytics, logLogin } from '@react-native-firebase/analytics';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import * as Keychain from 'react-native-keychain';

const DEVICE_ACCOUNT_CREDENTIALS_KEY = 'device-account';

export const useCreateDeviceAccount = () => {
  const [loading, setLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  const {
    appConfig: {
      blinkInstance: { authUrl },
    },
  } = useAppConfig();

  const { saveProfile } = useSaveSessionProfile();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Primary'>>();

  const getOrCreateCredentials = async (): Promise<{
    username: string;
    password: string;
  }> => {
    const credentials = await Keychain.getInternetCredentials(DEVICE_ACCOUNT_CREDENTIALS_KEY);
    const username = credentials ? credentials.username : await generateSecureRandomUUID();
    const password = credentials ? credentials.password : await generateSecureRandomUUID();

    if (!credentials) {
      const keychainRes = await Keychain.setInternetCredentials(
        DEVICE_ACCOUNT_CREDENTIALS_KEY,
        username,
        password,
      );
      if (!keychainRes) throw new Error('Failed to save credentials');
    }

    return { username, password };
  };

  const createDeviceAccountAndLogin = useCallback(
    async (appCheckToken: string, onClose?: () => void) => {
      try {
        setLoading(true);
        setHasError(false);

        if (__DEV__ && getDevScenario() === 'onboarding:device-account-fail') {
          throw new Error('Device account creation failed');
        }

        const { username, password } = await getOrCreateCredentials();
        const auth = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');

        logAttemptCreateDeviceAccount();

        const res = await fetch(`${authUrl}/auth/create/device-account`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            Appcheck: appCheckToken || 'undefined',
          },
        });

        const data: { result?: string } = await res.json();
        const authToken = data.result;

        if (!authToken) {
          throw new Error('Missing session token');
        }

        logCreatedDeviceAccount();
        logLogin(getAnalytics(), { method: 'device' });
        await saveProfile(authToken);
        navigation.replace('Primary');
        onClose?.();
      } catch (err) {
        setHasError(true);
        logCreateDeviceAccountFailure();

        reportError('create-device-account', err);

        // biome-ignore lint/suspicious/noConsole: deliberate error report alongside reportError
        console.error('Device account creation error:', err);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [authUrl, navigation, saveProfile],
  );

  return {
    createDeviceAccountAndLogin,
    loading,
    hasError,
    resetError: () => setHasError(false),
  };
};
