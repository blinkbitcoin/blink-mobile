import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkInfo } from '@app/components/atomic/blink-info';
import { Screen } from '@app/components/screen';
import { TelegramLoginButton } from '@app/components/telegram-login';
import { useDevScenario } from '@app/config/dev-scenario';

import { useI18nContext } from '@app/i18n/i18n-react';
import type { PhoneValidationStackParamList } from '@app/navigation/stack-param-lists';
import type { RouteProp } from '@react-navigation/native';
import { makeStyles, Text } from '@rn-vui/themed';
import type React from 'react';
import { useEffect } from 'react';
import { View } from 'react-native';

import { ErrorType, useTelegramLogin } from './telegram-auth';

export const TelegramLoginScreen: React.FC<{
  route: RouteProp<PhoneValidationStackParamList, 'telegramLoginValidate'>;
}> = ({ route }) => {
  const styles = useStyles();
  const { LL } = useI18nContext();

  const devScenario = useDevScenario();
  const isDevTelegramScenario =
    __DEV__ && (devScenario?.startsWith('onboarding:telegram-') ?? false);
  const {
    loading: hookLoading,
    error: hookError,
    isPollingForAuth: hookIsPollingForAuth,
    handleTelegramLogin,
  } = useTelegramLogin(route.params.phone, route.params.onboarding);

  const loading = isDevTelegramScenario ? false : hookLoading;
  const isPollingForAuth = isDevTelegramScenario
    ? devScenario === 'onboarding:telegram-polling'
    : hookIsPollingForAuth;
  const error = isDevTelegramScenario
    ? devScenario === 'onboarding:telegram-timeout'
      ? ErrorType.TimeoutError
      : devScenario === 'onboarding:telegram-open-error'
        ? ErrorType.OpenAppError
        : null
    : hookError;

  // Map useTelegramLogin errors
  let errorMessage: string | undefined;
  if (error) {
    switch (error) {
      case ErrorType.FetchParamsError:
        errorMessage = LL.TelegramValidationScreen.errorFetchParams();
        break;
      case ErrorType.FetchLoginError:
        errorMessage = LL.TelegramValidationScreen.errorFetchLogin();
        break;
      case ErrorType.TimeoutError:
        errorMessage = LL.TelegramValidationScreen.errorAuthTimeout();
        break;
      case ErrorType.OpenAppError:
        errorMessage = LL.TelegramValidationScreen.errorOpenAppError();
        break;
      default:
        errorMessage = typeof error === 'string' ? error : undefined;
    }
  }

  // Run handleTelegramLogin once on screen mount
  useEffect(() => {
    if (isDevTelegramScenario) return;
    handleTelegramLogin();
  }, [handleTelegramLogin, isDevTelegramScenario]);

  return (
    <Screen preset="scroll" style={styles.screenStyle} keyboardShouldPersistTaps="handled">
      <View>
        <Text type="h2" style={styles.text}>
          {LL.TelegramValidationScreen.text()}
        </Text>

        <Text type="p2" style={styles.description}>
          {LL.TelegramValidationScreen.description()}
        </Text>

        {errorMessage && (
          <View style={styles.errorContainer}>
            <BlinkErrorBox errorMessage={errorMessage} />
          </View>
        )}

        {isPollingForAuth && (
          <View style={styles.infoContainer}>
            <BlinkInfo>{LL.TelegramValidationScreen.waitingForAuthorization()}</BlinkInfo>
          </View>
        )}

        <TelegramLoginButton
          title={LL.TelegramValidationScreen.loginWithTelegram()}
          onPress={handleTelegramLogin}
          loading={loading || isPollingForAuth}
        />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  screenStyle: {
    padding: 20,
    flexGrow: 1,
  },
  text: {
    textAlign: 'center',
    marginBottom: 10,
  },
  description: {
    textAlign: 'center',
    color: colors.textMuted,
    marginBottom: 30,
  },
  errorContainer: {
    marginBottom: 20,
  },
  infoContainer: {
    marginBottom: 20,
  },
}));
