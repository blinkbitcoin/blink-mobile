import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { getDevScenario } from '@app/config/dev-scenario';
import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { labelledTestProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Input, makeStyles, Text } from '@rn-vui/themed';
import axios, { isAxiosError } from 'axios';
import * as React from 'react';
import { View } from 'react-native';
import validator from 'validator';

import { Screen } from '../../components/screen';

const useStyles = makeStyles(({ colors }) => ({
  screenStyle: {
    padding: 20,
    flexGrow: 1,
  },
  buttonsContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    marginBottom: 10,
  },
  inputContainer: {
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 48,
  },
  textContainer: {
    marginBottom: 20,
  },
  viewWrapper: { flex: 1 },

  inputContainerStyle: {
    flex: 1,
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 10,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
  },
  fieldFocused: {
    backgroundColor: colors.surfaceFocused,
  },
  errorContainer: {
    marginBottom: 20,
  },
}));

export const EmailLoginInitiateScreen: React.FC = () => {
  const styles = useStyles();
  const {
    appConfig: {
      blinkInstance: { authUrl },
    },
  } = useAppConfig();

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'emailLoginInitiate'>>();

  const [emailInput, setEmailInput] = React.useState<string>('');
  // The field autofocuses on mount, so start focused: no resting fill flashes first.
  const [isFieldFocused, setIsFieldFocused] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string>('');
  const [loading, setLoading] = React.useState<boolean>(false);

  const updateInput = (text: string) => {
    setEmailInput(text);
    setErrorMessage('');
  };

  const { LL } = useI18nContext();

  const submit = async () => {
    if (!validator.isEmail(emailInput)) {
      setErrorMessage(LL.EmailLoginInitiateScreen.invalidEmail());
      return;
    }

    if (__DEV__ && getDevScenario() === 'onboarding:email-login-ok') {
      navigation.navigate('emailLoginValidate', {
        emailLoginId: 'fixture-email-login-1',
        email: emailInput,
      });
      return;
    }

    setLoading(true);

    const url = `${authUrl}/auth/email/code`;

    try {
      const res = await axios({
        url,
        method: 'POST',
        data: {
          email: emailInput,
        },
      });
      // TODO: manage error on ip rate limit
      // TODO: manage error when trying the same email too often
      const emailLoginId = res.data.result;

      if (emailLoginId) {
        // biome-ignore lint/suspicious/noConsole: deliberate diagnostic log of the login flow id, pinned by email-login-initiate.spec.tsx
        console.log({ emailLoginId });
        navigation.navigate('emailLoginValidate', { emailLoginId, email: emailInput });
      } else {
        // biome-ignore lint/suspicious/noConsole: deliberate warning when the server returns no flow, pinned by the spec
        console.warn('no flow returned');
      }
    } catch (err) {
      // biome-ignore lint/suspicious/noConsole: deliberate error report for a failed login request, pinned by the spec
      console.error(err, 'error in setEmailMutation');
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
        setErrorMessage(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      preset="scroll"
      style={styles.screenStyle}
      keyboardOffset="navigationHeader"
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.viewWrapper}>
        <View style={styles.textContainer}>
          <Text type={'h2'}>{LL.EmailLoginInitiateScreen.header()}</Text>
        </View>

        <View style={styles.inputContainer}>
          <Input
            {...labelledTestProps(LL.EmailRegistrationInitiateScreen.placeholder())}
            placeholder={LL.EmailRegistrationInitiateScreen.placeholder()}
            autoCapitalize="none"
            inputContainerStyle={[
              styles.inputContainerStyle,
              isFieldFocused && styles.fieldFocused,
            ]}
            onFocus={() => setIsFieldFocused(true)}
            onBlur={() => setIsFieldFocused(false)}
            renderErrorMessage={false}
            textContentType="emailAddress"
            keyboardType="email-address"
            value={emailInput}
            onChangeText={updateInput}
            autoFocus={true}
          />
        </View>
        {errorMessage && (
          <View style={styles.errorContainer}>
            <BlinkErrorBox errorMessage={errorMessage} />
          </View>
        )}

        <View style={styles.buttonsContainer}>
          <BlinkPrimaryButton
            title={LL.EmailLoginInitiateScreen.send()}
            loading={loading}
            disabled={!emailInput}
            onPress={submit}
          />
        </View>
      </View>
    </Screen>
  );
};
