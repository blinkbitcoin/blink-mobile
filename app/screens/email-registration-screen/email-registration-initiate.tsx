import { gql } from '@apollo/client';
import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { Screen } from '@app/components/screen';
import { useUserEmailRegistrationInitiateMutation } from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { useLoginMethods } from '@app/screens/settings-screen/account/login-methods-hook';
import { LoginMethodAddition, TotpStepUpErrorCode } from '@app/types/two-factor-enforcement';
import { labelledTestProps } from '@app/utils/testProps';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Input, makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';
import { Alert, View } from 'react-native';
import validator from 'validator';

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
  secondaryButtonContainer: {
    marginTop: 15,
    marginBottom: -15,
  },
  inputContainer: {
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 48,
  },
  textContainer: {
    marginBottom: 25,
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

gql`
  mutation userEmailRegistrationInitiate($input: UserEmailRegistrationInitiateInput!) {
    userEmailRegistrationInitiate(input: $input) {
      errors {
        message
        code
      }
      emailRegistrationId
      me {
        id
        email {
          address
          verified
        }
      }
    }
  }
`;

type EmailRegistrationInitiateScreenProps = {
  route: RouteProp<RootStackParamList, 'emailRegistrationInitiate'>;
};

export const EmailRegistrationInitiateScreen: React.FC<EmailRegistrationInitiateScreenProps> = ({
  route,
}) => {
  const styles = useStyles();

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'emailRegistrationInitiate'>>();

  const [emailInput, setEmailInput] = React.useState<string>('');
  // The field autofocuses on mount, so start focused: no resting fill flashes first.
  const [isFieldFocused, setIsFieldFocused] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string>('');
  const [loading, setLoading] = React.useState<boolean>(false);
  const { onboarding = false, hasUsername = false } = route.params ?? {};

  const { LL } = useI18nContext();
  const [setEmailMutation] = useUserEmailRegistrationInitiateMutation();
  /** With an authenticator, the server asks for its code to add the address. */
  const { hasAuthenticator } = useLoginMethods();

  const askForCode = () =>
    navigation.navigate('loginMethodCode', {
      addition: LoginMethodAddition.Email,
      email: emailInput,
      onboarding,
      hasUsername,
    });

  const submit = async () => {
    if (!validator.isEmail(emailInput)) {
      setErrorMessage(LL.EmailRegistrationInitiateScreen.invalidEmail());
      return;
    }
    if (hasAuthenticator) {
      askForCode();
      return;
    }

    setLoading(true);

    try {
      const { data } = await setEmailMutation({
        variables: { input: { email: emailInput } },
      });

      const errors = data?.userEmailRegistrationInitiate.errors;
      /** An authenticator added on another device since the account was last read. */
      const isCodeRequired = errors?.[0]?.code === TotpStepUpErrorCode.CodeRequired;
      if (isCodeRequired) {
        askForCode();
        return;
      }
      if (errors && errors.length > 0) {
        // biome-ignore lint/suspicious/noConsole: deliberate diagnostic of the mutation's errors, pinned by email-registration-initiate.spec.tsx
        console.log(errors, 'errors');
        setErrorMessage(errors[0].message);
        return;
      }

      const emailRegistrationId = data?.userEmailRegistrationInitiate.emailRegistrationId;

      if (emailRegistrationId) {
        navigation.navigate('emailRegistrationValidate', {
          emailRegistrationId,
          email: emailInput,
          onboarding,
          hasUsername,
        });
      } else {
        setErrorMessage(LL.EmailRegistrationInitiateScreen.missingEmailRegistrationId());
      }
    } catch (err) {
      if (err instanceof Error) {
        Alert.alert(LL.common.error(), err.message);
      }
      // biome-ignore lint/suspicious/noConsole: deliberate error report for a failed registration request, pinned by the spec
      console.error(err, 'error in setEmailMutation');
    } finally {
      setLoading(false);
    }
  };

  const onboardingNavigate = () => {
    if (hasUsername) {
      navigation.navigate('onboarding', {
        screen: 'supportScreen',
      });
      return;
    }

    navigation.navigate('onboarding', {
      screen: 'lightningBenefits',
      params: { onboarding },
    });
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
          <Text type={'h2'}>{LL.EmailRegistrationInitiateScreen.header()}</Text>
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
            onChangeText={setEmailInput}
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
            title={LL.EmailRegistrationInitiateScreen.send()}
            loading={loading}
            disabled={!validator.isEmail(emailInput)}
            onPress={submit}
          />
          {onboarding && (
            <BlinkSecondaryButton
              title={LL.common.notNow()}
              onPress={onboardingNavigate}
              containerStyle={styles.secondaryButtonContainer}
            />
          )}
        </View>
      </View>
    </Screen>
  );
};
