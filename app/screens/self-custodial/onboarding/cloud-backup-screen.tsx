import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { CheckboxRow } from '@app/components/checkbox-row';
import { IconHero } from '@app/components/icon-hero';
import { InfoBanner } from '@app/components/info-banner';
import { PasswordInput } from '@app/components/password-input';
import { RichText } from '@app/components/rich-text';
import { Screen } from '@app/components/screen';
import { useScreenSecurity } from '@app/hooks/use-screen-security';
import { useI18nContext } from '@app/i18n/i18n-react';
import {
  MigrationCheckpoint,
  useMigrationBackupCheckpoint,
} from '@app/screens/account-migration/hooks';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

import { useCloudBackup, useCloudBackupForm } from './hooks';
import { getCloudProviderName } from './utils';

export const CloudBackupScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const cloudProvider = getCloudProviderName(LL);

  // The encryption password is typed here, and PasswordInput's eye toggle shows it in
  // plain text. Guarded from mount, not from the moment encryption is switched on, so
  // the first keystroke never lands on an unguarded frame.
  useScreenSecurity();

  const {
    isEncrypted,
    autoBundleSync,
    isAutoBundleSyncKnown,
    isAutoBundleSyncLoading,
    canSyncBundle,
    toggleAutoBundleSync,
    password,
    confirmPassword,
    toggleEncryption,
    setPassword,
    setConfirmPassword,
    markPasswordTouched,
    markConfirmPasswordTouched,
    passwordError,
    confirmPasswordError,
    isValid,
  } = useCloudBackupForm();

  const { handleBackup, loading } = useCloudBackup({
    isEncrypted,
    password,
    autoBundleSync,
    isAutoBundleSyncKnown,
  });

  useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup);

  /** The backup commits the choices and the passphrase it was started with, so they
   *  stay put while it runs; the opt-in also waits for the stored choice it starts from. */
  const isAutoBundleSyncDisabled = !canSyncBundle || isAutoBundleSyncLoading || loading;
  const isContinueDisabled = !isValid || isAutoBundleSyncLoading || loading;

  const autoBundleHint = canSyncBundle
    ? LL.BackupScreen.CloudBackup.autoBundleHint()
    : LL.BackupScreen.CloudBackup.autoBundleNeedsPassword();

  return (
    <Screen preset="fixed">
      <View style={styles.container}>
        <View>
          <View style={styles.heroContainer}>
            <IconHero
              icon="cloud"
              iconColor={colors._green}
              title={LL.BackupScreen.CloudBackup.title()}
              subtitle={LL.BackupScreen.CloudBackup.description({
                provider: cloudProvider,
              })}
            />
          </View>

          <View style={styles.formContainer}>
            <CheckboxRow
              label={LL.BackupScreen.CloudBackup.encryptCheckbox()}
              isChecked={isEncrypted}
              onPress={toggleEncryption}
              disabled={loading}
              centered
              {...testProps('encrypt-checkbox')}
            />

            {isEncrypted && (
              <View style={styles.encryptionFields}>
                <PasswordInput
                  label={LL.BackupScreen.CloudBackup.password()}
                  value={password}
                  onChangeText={setPassword}
                  onBlur={markPasswordTouched}
                  placeholder={LL.BackupScreen.CloudBackup.passwordPlaceholder()}
                  error={passwordError}
                  disabled={loading}
                  {...testProps('cloud-password-input')}
                />
                <PasswordInput
                  label={LL.BackupScreen.CloudBackup.confirmPassword()}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onBlur={markConfirmPasswordTouched}
                  placeholder={LL.BackupScreen.CloudBackup.confirmPasswordPlaceholder()}
                  error={confirmPasswordError}
                  disabled={loading}
                  {...testProps('cloud-confirm-password-input')}
                />

                <InfoBanner
                  title={LL.BackupScreen.CloudBackup.importantTitle()}
                  icon="warning"
                  iconColor="warning"
                >
                  <RichText
                    text={LL.BackupScreen.CloudBackup.importantMessage({
                      bold: `<bold>${LL.BackupScreen.CloudBackup.importantMessageBold()}</bold>`,
                    })}
                  />
                </InfoBanner>
              </View>
            )}

            <CheckboxRow
              label={LL.BackupScreen.CloudBackup.autoBundleCheckbox()}
              isChecked={autoBundleSync}
              onPress={toggleAutoBundleSync}
              disabled={isAutoBundleSyncDisabled}
              centered
              {...testProps('auto-bundle-checkbox')}
            />
            <Text style={styles.hint}>{autoBundleHint}</Text>
          </View>
        </View>

        <View style={styles.buttonsContainer}>
          <BlinkPrimaryButton
            title={LL.BackupScreen.CloudBackup.continueButton()}
            disabled={isContinueDisabled}
            loading={loading}
            onPress={handleBackup}
            {...testProps('cloud-backup-continue')}
          />
        </View>
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  heroContainer: {
    paddingBottom: 20,
  },
  formContainer: {
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 14,
    alignItems: 'center',
  },
  hint: {
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.grey2,
  },
  encryptionFields: {
    gap: 0,
    alignSelf: 'stretch',
  },
  buttonsContainer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 10,
  },
}));
