import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { PasswordInput } from '@app/components/password-input';
import { useScreenSecurity } from '@app/hooks/use-screen-security';
import { useI18nContext } from '@app/i18n/i18n-react';
import { PhraseStep, type RootStackParamList } from '@app/navigation/stack-param-lists';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import type React from 'react';
import { useEffect, useLayoutEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { OnboardingScreenLayout } from '../layouts';

import { CloudBackupPicker } from './cloud-backup-picker';
import { useCloudRestore } from './hooks/use-cloud-restore';

export const CloudRestoreScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  // The decryption password is typed here, and PasswordInput's eye toggle shows it in
  // plain text. Guarded from the first render, not from the password step, so no step
  // paints unguarded.
  useScreenSecurity();

  const {
    isLoading,
    hasError,
    isNotFound,
    isCancelled,
    isPicker,
    isPassword,
    entries,
    password,
    setPassword,
    passwordError,
    errorMessage,
    loadCloudBackups,
    handlePick,
    handleDecrypt,
  } = useCloudRestore();

  const hasErrorMessage = errorMessage !== null;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isPicker ? LL.RestoreScreen.pickBackupTitle() : '',
    });
  }, [isPicker, navigation, LL]);

  useEffect(() => {
    if (isCancelled) navigation.goBack();
  }, [isCancelled, navigation]);

  if (isLoading) {
    return (
      <OnboardingScreenLayout>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" {...testProps('restore-loading')} />
          <Text style={styles.loadingText}>{LL.RestoreScreen.restoring()}</Text>
        </View>
      </OnboardingScreenLayout>
    );
  }

  if (isNotFound || hasError) {
    return (
      <OnboardingScreenLayout
        footer={
          <>
            <BlinkPrimaryButton
              title={LL.RestoreScreen.restore()}
              onPress={() =>
                navigation.navigate('selfCustodialRestorePhrase', {
                  step: PhraseStep.First,
                })
              }
              {...testProps('try-manual-button')}
            />
            <BlinkSecondaryButton
              title={LL.common.tryAgain()}
              onPress={loadCloudBackups}
              {...testProps('retry-download-button')}
            />
          </>
        }
      >
        <Text type="h1" style={styles.title} {...testProps('no-backup-title')}>
          {isNotFound ? LL.RestoreScreen.noBackupFound() : LL.RestoreScreen.restoreFailed()}
        </Text>
        {isNotFound && (
          <Text style={styles.description}>{LL.RestoreScreen.noBackupDescription()}</Text>
        )}
        {hasErrorMessage && (
          <Text style={styles.description} {...testProps('restore-error-description')}>
            {errorMessage}
          </Text>
        )}
      </OnboardingScreenLayout>
    );
  }

  if (isPicker) {
    return (
      <OnboardingScreenLayout scrollable>
        <Text style={styles.pickerDescription} {...testProps('cloud-backup-picker-description')}>
          {LL.RestoreScreen.pickBackupDescription()}
        </Text>
        <CloudBackupPicker entries={entries} onSelect={handlePick} />
      </OnboardingScreenLayout>
    );
  }

  if (isPassword) {
    return (
      <OnboardingScreenLayout
        scrollable
        keyboardShouldPersistTaps="handled"
        footer={
          <BlinkPrimaryButton
            title={LL.RestoreScreen.restore()}
            disabled={password.length === 0}
            onPress={handleDecrypt}
            {...testProps('restore-decrypt-button')}
          />
        }
      >
        <Text type="h1" style={styles.title}>
          {LL.RestoreScreen.enterPassword()}
        </Text>
        <PasswordInput
          label={LL.BackupScreen.CloudBackup.password()}
          accessibilityLabel={LL.BackupScreen.CloudBackup.encryptionPassword()}
          value={password}
          onChangeText={setPassword}
          error={passwordError ?? undefined}
          {...testProps('restore-password-input')}
        />
      </OnboardingScreenLayout>
    );
  }

  return null;
};

const useStyles = makeStyles(({ colors }) => ({
  title: {
    marginBottom: 12,
  },
  description: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
  },
  pickerDescription: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
    marginTop: 10,
    marginBottom: 12,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
}));
