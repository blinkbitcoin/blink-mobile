import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { IconHero } from '@app/components/icon-hero';
import { getDevScenario } from '@app/config/dev-scenario';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { PhraseStep, type RootStackParamList } from '@app/navigation/stack-param-lists';
import { reportError } from '@app/utils/error-logging';
import { testProps } from '@app/utils/testProps';
import { toastShow } from '@app/utils/toast';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';

import { CredentialError, useCredentialBackup } from '../hooks';
import { usePasswordManagerOffered } from '../hooks/use-password-manager-offered';
import { OnboardingScreenLayout } from '../layouts';
import { getCloudProviderName } from '../utils';

import { useRestoreWallet } from './hooks/use-restore-wallet';

const showRestoreErrorToast = (error: CredentialError, LL: TranslationFunctions): void => {
  switch (error) {
    case CredentialError.UserCancelled:
      return;
    case CredentialError.NoProvider:
    case CredentialError.Unsupported:
      toastShow({ message: LL.RestoreScreen.noBackupFound(), LL });
      return;
    case CredentialError.Unknown:
      toastShow({ message: LL.RestoreScreen.restoreFailed(), LL });
      return;
    default: {
      /** Compile-time exhaustiveness stays, but the native module can return an error
       *  string no CredentialError models; a runtime throw here reached the un-awaited
       *  onPress as an unhandled promise rejection, so report and toast instead. */
      const _exhaustive: never = error;
      reportError(
        'Restore credential error unhandled',
        new Error(`Unknown credential error: ${_exhaustive}`),
        { alwaysRecord: true },
      );
      toastShow({ message: LL.RestoreScreen.restoreFailed(), LL });
    }
  }
};

export const RestoreMethodScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { read, loading: credentialLoading } = useCredentialBackup();
  const isPasswordManagerOffered = usePasswordManagerOffered();
  const { requestRestore } = useRestoreWallet();
  const cloudProvider = getCloudProviderName(LL);
  const triggeredOutageRef = useRef(false);

  useEffect(() => {
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (!triggeredOutageRef.current && __DEV__) {
      const scenario = getDevScenario();
      if (scenario === 'account:restore-outage') {
        triggeredOutageRef.current = true;
        navigation.navigate('selfCustodialOperatorUnreachable');
      } else if (scenario === 'account:restore-fail') {
        triggeredOutageRef.current = true;
        requestRestore(
          'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
        ).catch(() => {});
      }
    }
  }, [navigation, requestRestore]);

  /** read() itself can reject (native module failure); this handler is wired straight to
   *  onPress, so a rejection here would be unhandled — catch, report, and toast. */
  const handleCredentialRestore = useCallback(async () => {
    try {
      const result = await read();
      if (!result.success) {
        showRestoreErrorToast(result.error, LL);
        return;
      }
      await requestRestore(result.mnemonic).catch(() => {});
    } catch (err) {
      reportError('Restore credential read', err);
      toastShow({ message: LL.RestoreScreen.restoreFailed(), LL });
    }
  }, [read, requestRestore, LL]);

  return (
    <OnboardingScreenLayout
      footer={
        <>
          <BlinkPrimaryButton
            title={cloudProvider}
            onPress={() => navigation.navigate('selfCustodialCloudRestore')}
            {...testProps('restore-cloud-button')}
          />
          {isPasswordManagerOffered && (
            <BlinkSecondaryButton
              title={LL.BackupScreen.BackupMethod.passwordManager()}
              onPress={handleCredentialRestore}
              loading={credentialLoading}
              {...testProps('restore-credential-button')}
            />
          )}
          <BlinkSecondaryButton
            title={LL.BackupScreen.BackupMethod.manualBackup()}
            onPress={() =>
              navigation.navigate('selfCustodialRestorePhrase', {
                step: PhraseStep.First,
              })
            }
            {...testProps('restore-manual-button')}
          />
        </>
      }
    >
      <IconHero
        icon="cloud"
        iconColor={colors.success}
        title={LL.RestoreScreen.title()}
        subtitle={LL.RestoreScreen.description()}
      />
    </OnboardingScreenLayout>
  );
};
