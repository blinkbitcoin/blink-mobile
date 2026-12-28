import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { IconHero } from '@app/components/icon-hero';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';

import { MigrationCheckpoint, useMigrationBackupCheckpoint } from '../../account-migration/hooks';

import { useBackupMethods } from './hooks';
import { usePasswordManagerOffered } from './hooks/use-password-manager-offered';
import { OnboardingScreenLayout } from './layouts';
import { getCloudProviderName } from './utils';

export const BackupMethodScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();

  const {
    isCredentialBackupAvailable,
    credentialLoading,
    handleCredentialBackup,
    handleCloudBackup,
    handleManualBackup,
  } = useBackupMethods();

  useMigrationBackupCheckpoint(MigrationCheckpoint.BackupMethod);

  const cloudProvider = getCloudProviderName(LL);
  const isPasswordManagerOffered = usePasswordManagerOffered();
  const canShowCredentialBackup = isPasswordManagerOffered && isCredentialBackupAvailable;

  return (
    <OnboardingScreenLayout
      footer={
        <>
          <BlinkPrimaryButton
            title={cloudProvider}
            onPress={handleCloudBackup}
            {...testProps('backup-cloud-button')}
          />
          {canShowCredentialBackup && (
            <BlinkSecondaryButton
              title={LL.BackupScreen.BackupMethod.passwordManager()}
              onPress={handleCredentialBackup}
              loading={credentialLoading}
              {...testProps('backup-credential-button')}
            />
          )}
          <BlinkSecondaryButton
            title={LL.BackupScreen.BackupMethod.manualBackup()}
            onPress={handleManualBackup}
            {...testProps('backup-manual-button')}
          />
        </>
      }
    >
      <IconHero
        icon="cloud"
        iconColor={colors.success}
        title={LL.BackupScreen.BackupMethod.title()}
        subtitle={LL.BackupScreen.BackupMethod.subtitle({ provider: cloudProvider })}
      />
    </OnboardingScreenLayout>
  );
};
