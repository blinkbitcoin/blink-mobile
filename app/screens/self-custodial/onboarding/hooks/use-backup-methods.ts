import { getDevScenario } from '@app/config/dev-scenario';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { logSelfCustodialBackupCompleted } from '@app/self-custodial/analytics';
import { deriveWalletIdentityPubkey } from '@app/self-custodial/bridge';
import { useSparkNetwork } from '@app/self-custodial/hooks/use-spark-network';
import { BackupMethod } from '@app/self-custodial/providers/backup-state';
import { reportError } from '@app/utils/error-logging';
import { toastShow } from '@app/utils/toast';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback } from 'react';
import { useCompleteBackup } from './use-complete-backup';
import {
  CredentialError,
  isCredentialBackupAvailable,
  useCredentialBackup,
} from './use-credential-backup';
import { useLoadWalletMnemonic } from './use-wallet-mnemonic';

const showBackupErrorToast = (error: CredentialError, LL: TranslationFunctions): void => {
  switch (error) {
    case CredentialError.UserCancelled:
      return;
    case CredentialError.NoProvider:
    case CredentialError.Unsupported:
      toastShow({
        message: LL.BackupScreen.BackupMethod.passwordManagerUnavailable(),
        LL,
      });
      return;
    case CredentialError.Unknown:
      toastShow({
        message: LL.BackupScreen.BackupMethod.passwordManagerBackupFailed(),
        LL,
      });
      return;
    default: {
      const _exhaustive: never = error;
      throw new Error(`Unknown credential error: ${_exhaustive}`);
    }
  }
};

export const useBackupMethods = () => {
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const loadMnemonic = useLoadWalletMnemonic();
  const network = useSparkNetwork();
  const completeBackup = useCompleteBackup();
  const { selfCustodialEntries } = useAccountRegistry();
  const credentialBackupAvailable = isCredentialBackupAvailable(selfCustodialEntries.length);

  const { save, loading: credentialLoading } = useCredentialBackup();

  /** The phrase is read from the keychain here, on the credential tap, rather than eagerly
   *  on mount: cloud and manual leave this screen and load it themselves. */
  const handleCredentialBackup = useCallback(async () => {
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (__DEV__ && getDevScenario() === 'account:password-manager-save') {
      toastShow({
        message: LL.BackupScreen.BackupMethod.passwordManagerBackupSaved(),
        type: 'success',
        LL,
      });
      completeBackup({ method: BackupMethod.Keychain });
      return;
    }
    const mnemonic = await loadMnemonic();
    const identityPubkey = mnemonic
      ? await deriveWalletIdentityPubkey(mnemonic, network).catch((err) => {
          reportError('deriveWalletIdentityPubkey', err);
          return '';
        })
      : '';
    if (!identityPubkey) {
      toastShow({
        message: LL.BackupScreen.BackupMethod.passwordManagerBackupFailed(),
        LL,
      });
      return;
    }

    const result = await save(identityPubkey, mnemonic);
    if (!result.success) {
      showBackupErrorToast(result.error, LL);
      return;
    }

    logSelfCustodialBackupCompleted({ backupMethod: 'keychain' });
    toastShow({
      message: LL.BackupScreen.BackupMethod.passwordManagerBackupSaved(),
      type: 'success',
      LL,
    });
    completeBackup({ method: BackupMethod.Keychain });
  }, [save, completeBackup, LL, loadMnemonic, network]);

  const handleCloudBackup = useCallback(() => {
    navigation.navigate('selfCustodialCloudBackup');
  }, [navigation]);

  const handleManualBackup = useCallback(() => {
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (
      __DEV__ &&
      (getDevScenario() === 'account:manual-backup-ok' ||
        getDevScenario() === 'account:manual-backup-first')
    ) {
      navigation.navigate('selfCustodialBackupPhraseConfirm', {
        challenges: [
          { index: 0, word: 'abandon' },
          { index: 1, word: 'ability' },
          { index: 2, word: 'able' },
        ],
      });
      return;
    }
    navigation.navigate('selfCustodialBackupSecurityChecks');
  }, [navigation]);

  return {
    isCredentialBackupAvailable: credentialBackupAvailable,
    credentialLoading,
    handleCredentialBackup,
    handleCloudBackup,
    handleManualBackup,
  };
};
