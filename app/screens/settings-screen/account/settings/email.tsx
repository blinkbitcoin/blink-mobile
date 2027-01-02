import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useUserEmailDeleteMutation } from '@app/graphql/generated';
import { useEmailReverification } from '@app/hooks/use-email-reverification';
import { useSaveSessionProfile } from '@app/hooks/use-save-session-profile';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { toastShow } from '@app/utils/toast';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Alert } from 'react-native';
import { SettingsRow } from '../../row';
import { useLoginMethods } from '../login-methods-hook';

const title = (
  email: string | undefined,
  emailVerified: boolean,
  LL: TranslationFunctions,
): string => {
  if (email) {
    if (emailVerified) return email?.toString();
    return LL.AccountScreen.unverifiedEmail();
  }
  return LL.AccountScreen.tapToAddEmail();
};

export const EmailSetting: React.FC = () => {
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { loading, email, emailVerified, bothEmailAndPhoneVerified } = useLoginMethods();
  const { updateCurrentProfile } = useSaveSessionProfile();

  const [emailDeleteMutation, { loading: emDelLoading }] = useUserEmailDeleteMutation();
  const { promptReverification, spinner: reverifying } = useEmailReverification();

  const deleteEmail = async () => {
    try {
      await emailDeleteMutation();
      await updateCurrentProfile();
      toastShow({
        type: 'success',
        message: LL.AccountScreen.emailDeletedSuccessfully(),
        LL,
      });
    } catch (err) {
      Alert.alert(LL.common.error(), err instanceof Error ? err.message : '');
    }
  };

  const deleteEmailPrompt = async () => {
    Alert.alert(
      LL.AccountScreen.deleteEmailPromptTitle(),
      LL.AccountScreen.deleteEmailPromptContent(),
      [
        { text: LL.common.cancel(), onPress: () => {} },
        {
          text: LL.common.yes(),
          onPress: async () => {
            deleteEmail();
          },
        },
      ],
    );
  };

  const rightIconAction = email
    ? () => {
        if (emailVerified) {
          if (bothEmailAndPhoneVerified) {
            deleteEmailPrompt();
          }
          return;
        }
        promptReverification(email);
      }
    : undefined;

  const RightIcon = email ? (
    emailVerified ? (
      bothEmailAndPhoneVerified ? (
        <BlinkIcon accessible={false} name="close" size={20} color={colors.error} />
      ) : null
    ) : (
      <BlinkIcon accessible={false} name="refresh" size={20} color={colors.accent} />
    )
  ) : undefined;

  return (
    <SettingsRow
      loading={loading}
      spinner={emDelLoading || reverifying}
      title={title(email, emailVerified, LL)}
      leftBlinkIcon="email-add"
      action={email ? null : () => navigate('emailRegistrationInitiate')}
      rightIcon={RightIcon}
      rightIconAction={rightIconAction}
      rightIconLabel={
        emailVerified ? LL.AccountScreen.removeEmail() : LL.AccountScreen.emailUnverified()
      }
    />
  );
};
