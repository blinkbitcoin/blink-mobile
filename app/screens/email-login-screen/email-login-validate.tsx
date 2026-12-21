import { CodeInput } from '@app/components/code-input';
import { getDevScenario } from '@app/config/dev-scenario';
import { useAppConfig, useSaveSessionProfile } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { getAnalytics, logLogin } from '@react-native-firebase/analytics';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios, { isAxiosError } from 'axios';
import * as React from 'react';
import { useCallback, useState } from 'react';

type EmailLoginValidateScreenProps = {
  route: RouteProp<RootStackParamList, 'emailLoginValidate'>;
};

export const EmailLoginValidateScreen: React.FC<EmailLoginValidateScreenProps> = ({ route }) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'emailLoginValidate'>>();

  const [errorMessage, setErrorMessage] = React.useState<string>('');

  const {
    appConfig: {
      blinkInstance: { authUrl },
    },
  } = useAppConfig();

  const { LL } = useI18nContext();
  const { saveProfile } = useSaveSessionProfile();

  const [loading, setLoading] = useState(false);
  const { emailLoginId, email } = route.params;

  const send = useCallback(
    async (code: string) => {
      if (__DEV__ && getDevScenario() === 'onboarding:email-login-ok') {
        saveProfile('fixture-email-auth-token');
        navigation.replace('Primary');
        return;
      }
      try {
        setLoading(true);

        const url = `${authUrl}/auth/email/login`;

        const res2 = await axios({
          url,
          method: 'POST',
          data: {
            code,
            emailLoginId,
          },
        });

        const authToken = res2.data.result.authToken;
        const totpRequired = res2.data.result.totpRequired;

        if (authToken) {
          if (totpRequired) {
            navigation.navigate('totpLoginValidate', {
              authToken,
            });
          } else {
            logLogin(getAnalytics(), { method: 'email' });
            saveProfile(authToken);
            navigation.replace('Primary');
          }
        } else {
          throw new Error(LL.common.errorAuthToken());
        }
      } catch (err) {
        // biome-ignore lint/suspicious/noConsole: deliberate error report for a failed login validation, pinned by the spec
        console.error(err, 'error axios');
        if (isAxiosError(err)) {
          // biome-ignore-start lint/suspicious/noConsole: deliberate diagnostics of the failed axios request (status and payload are pinned by the spec)
          console.log(err.message); // Gives you the basic error message
          console.log(err.response?.data); // Gives you the response payload from the server
          console.log(err.response?.status); // Gives you the HTTP status code
          console.log(err.response?.headers); // Gives you the response headers

          // If the request was made but no response was received
          if (!err.response) {
            console.log(err.request);
          }
          // biome-ignore-end lint/suspicious/noConsole: end of the axios diagnostics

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
    [emailLoginId, navigation, authUrl, saveProfile, LL],
  );

  const header = LL.EmailLoginValidateScreen.header({ email });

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
