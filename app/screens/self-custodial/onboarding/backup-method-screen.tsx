import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { IconHero } from '@app/components/icon-hero';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Platform } from 'react-native';

import { MigrationCheckpoint, useMigrationBackupCheckpoint } from '../../account-migration/hooks';

import { useBackupMethods } from './hooks';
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
  /** Credential-based backup is not yet wired on iOS (see the TODO below). */
  const isNonIosPlatform = Platform.OS !== 'ios';
  const canShowCredentialBackup = isNonIosPlatform && isCredentialBackupAvailable;

  return (
    <OnboardingScreenLayout
      footer={
        <>
          <BlinkPrimaryButton
            title={cloudProvider}
            onPress={handleCloudBackup}
            {...testProps('backup-cloud-button')}
          />
          {/* TODO: disabled on iOS while credential-based backup integration is completed */}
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
        iconColor={colors.staticSuccess}
        title={LL.BackupScreen.BackupMethod.title()}
        subtitle={LL.BackupScreen.BackupMethod.subtitle({ provider: cloudProvider })}
      />
    </OnboardingScreenLayout>
  );
};
