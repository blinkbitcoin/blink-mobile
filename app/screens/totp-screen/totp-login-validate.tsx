import { CodeInput } from '@app/components/code-input';
import { getDevScenario } from '@app/config/dev-scenario';
import { useAppConfig, useSaveSessionProfile } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { getAnalytics, logLogin } from '@react-native-firebase/analytics';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios, { isAxiosError } from 'axios';
import type React from 'react';
import { useCallback, useState } from 'react';

type Props = {
  route: RouteProp<RootStackParamList, 'totpLoginValidate'>;
};

export const TotpLoginValidateScreen: React.FC<Props> = ({ route }) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'totpLoginValidate'>>();

  const [errorMessage, setErrorMessage] = useState<string>('');
  const { saveProfile } = useSaveSessionProfile();

  const [loading, setLoading] = useState(false);
  const authToken = route.params.authToken;

  const {
    appConfig: {
      blinkInstance: { authUrl },
    },
  } = useAppConfig();

  const { LL } = useI18nContext();

  const send = useCallback(
    async (code: string) => {
      try {
        setLoading(true);
        if (__DEV__ && getDevScenario() === 'onboarding:phone-2fa') {
          if (code === '000000') {
            saveProfile(authToken);
            navigation.reset({ routes: [{ name: 'Primary' }] });
            return null;
          }
          setErrorMessage(LL.TotpLoginValidateScreen.errorLoggingIn());
          return null;
        }

        const url = `${authUrl}/auth/totp/validate`;

        const response = await axios({
          url,
          method: 'POST',
          data: {
            totpCode: code,
            authToken,
          },
        });

        const success = response.status === 200;
        if (success) {
          logLogin(getAnalytics(), {
            method: 'email-2fa',
          });

          saveProfile(authToken);
          navigation.reset({
            routes: [{ name: 'Primary' }],
          });
          return null;
        }
      } catch (err) {
        // biome-ignore-start lint/suspicious/noConsole: deliberate diagnostics for a failed 2FA login (error, message, payload, status, headers); the spec pins this output
        console.error(err, 'error axios');
        if (isAxiosError(err)) {
          console.log(err.message); // Gives you the basic error message
          console.log(err.response?.data); // Gives you the response payload from the server
          console.log(err.response?.status); // Gives you the HTTP status code
          console.log(err.response?.headers); // Gives you the response headers

          // If the request was made but no response was received
          if (!err.response) {
            console.log(err.request);
          }
          // biome-ignore-end lint/suspicious/noConsole: end of the 2FA login diagnostics

          if (err.response?.data?.error) {
            setErrorMessage(err.response?.data?.error);
          } else {
            setErrorMessage(err.message);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [authToken, navigation, authUrl, saveProfile, LL.TotpLoginValidateScreen],
  );

  const header = LL.TotpLoginValidateScreen.content();

  return (
    <CodeInput
      send={send}
      header={header}
      loading={loading}
      errorMessage={errorMessage}
      setErrorMessage={setErrorMessage}
    />
  );
};
