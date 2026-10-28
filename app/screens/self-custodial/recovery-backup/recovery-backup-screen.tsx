import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { Switch } from '@app/components/atomic/switch';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { IconHero } from '@app/components/icon-hero';
import { InfoBanner } from '@app/components/info-banner';
import { Screen } from '@app/components/screen';
import { WalletCurrency } from '@app/graphql/generated';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useI18nContext } from '@app/i18n/i18n-react';
import {
  isCloudSeedBackupCompleted,
  isPasswordProtectedCloudSeedBackup,
  useBackupState,
} from '@app/self-custodial/providers/backup-state';
import { testProps } from '@app/utils/testProps';
import { useFocusEffect } from '@react-navigation/native';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { getCloudProviderName } from '../onboarding/utils';
import { useRecoveryBundleActions } from './use-recovery-bundle-actions';

export const RecoveryBackupScreen: React.FC = () => {
  const { LL, locale } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  // Cloud sync follows the seed backup and is opt-in: only offered once the
  // user backed up their wallet to iCloud/Google Drive WITH a password (the
  // seed-encrypted bundle must never sit next to an unencrypted seed), and it
  // targets the same provider.
  const { backupState } = useBackupState();
  const cloudSeedBackupActive = isCloudSeedBackupCompleted(backupState);
  const cloudSeedBackupPasswordProtected = isPasswordProtectedCloudSeedBackup(backupState);

  const {
    bundleState,
    settings,
    settingsLoaded,
    refreshing,
    uploading,
    sharing,
    copying,
    reloadState,
    handleRefresh,
    handleShare,
    handleCopy,
    handleCloudUpload,
    handleSetAutoRefresh,
    handleSetCloudSync,
  } = useRecoveryBundleActions();

  useFocusEffect(
    useCallback(() => {
      reloadState().catch(() => {});
    }, [reloadState]),
  );

  const [showHowItWorks, setShowHowItWorks] = useState(false);

  /** R3: on-chain recovery moves Bitcoin only. A user holding Dollars would
   *  otherwise read "covers your balance" as covering all of it. */
  const { wallets } = useActiveWallet();
  const hasDollarBalance = wallets.some(
    (w) => w.walletCurrency === WalletCurrency.Usd && Number(w.balance.amount) > 0,
  );

  const loading = bundleState === undefined;
  const hasBundle = Boolean(bundleState);
  const cloudSyncEnabled = cloudSeedBackupPasswordProtected && settings.cloudSync;
  const provider = getCloudProviderName(LL);
  // Memoized: toLocaleString can be expensive with large ICU datasets on
  // some Android devices, and this re-renders on every state change.
  const formatWhen = useMemo(
    () => (unixMs: number) => new Date(unixMs).toLocaleString(locale),
    [locale],
  );

  return (
    <Screen preset="scroll">
      <View style={styles.container}>
        <View style={styles.heroContainer}>
          <IconHero
            icon="shield"
            iconColor={colors.primary}
            title={LL.RecoveryBundleScreen.title()}
            subtitle={LL.RecoveryBundleScreen.description()}
          />
        </View>

        <View style={styles.statusContainer}>
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : bundleState ? (
            <>
              <Text type="p2">
                {LL.RecoveryBundleScreen.lastRefreshed({
                  when: formatWhen(bundleState.savedAt),
                })}
              </Text>
              <Text type="p2">
                {LL.RecoveryBundleScreen.leavesCovered({
                  count: bundleState.leafCount,
                })}
              </Text>
              {cloudSyncEnabled && (
                <Text type="p2">
                  {bundleState.cloudSyncedAt
                    ? LL.RecoveryBundleScreen.cloudSynced({
                        when: formatWhen(bundleState.cloudSyncedAt),
                      })
                    : LL.RecoveryBundleScreen.cloudNotSynced()}
                </Text>
              )}
            </>
          ) : (
            <Text type="p2">{LL.RecoveryBundleScreen.noBundleYet()}</Text>
          )}
        </View>

        {hasDollarBalance && (
          <View style={styles.noteContainer}>
            <InfoBanner icon="info" iconColor="primary">
              <Text type="p3">{LL.RecoveryBundleScreen.dollarNotCovered()}</Text>
            </InfoBanner>
          </View>
        )}

        <View style={styles.noteContainer}>
          <BlinkSecondaryButton
            title={LL.RecoveryBundleScreen.howItWorksCta()}
            onPress={() => setShowHowItWorks(true)}
            {...testProps('recovery-how-it-works')}
          />
        </View>

        <CustomModal
          isVisible={showHowItWorks}
          toggleModal={() => setShowHowItWorks(false)}
          showCloseIconButton={true}
          title={LL.RecoveryBundleScreen.howItWorksTitle()}
          body={
            <Text type="p2" style={styles.modalBody}>
              {LL.RecoveryBundleScreen.howItWorksBody()}
            </Text>
          }
          primaryButtonTitle={LL.common.ok()}
          primaryButtonOnPress={() => setShowHowItWorks(false)}
        />

        <View style={styles.settingsContainer}>
          <View style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <Text type="p2">{LL.RecoveryBundleScreen.autoRefreshLabel()}</Text>
              <Text type="p3" color={colors.grey3}>
                {LL.RecoveryBundleScreen.autoRefreshHint()}
              </Text>
            </View>
            <Switch
              value={settings.autoRefresh}
              onValueChange={(enabled) => {
                handleSetAutoRefresh(enabled).catch(() => {});
              }}
              disabled={!settingsLoaded}
              testID="recovery-bundle-auto-refresh-switch"
            />
          </View>

          {cloudSeedBackupActive &&
            (cloudSeedBackupPasswordProtected ? (
              <View style={styles.settingRow}>
                <View style={styles.settingLabelContainer}>
                  <Text type="p2">{LL.RecoveryBundleScreen.cloudSyncLabel()}</Text>
                  <Text type="p3" color={colors.grey3}>
                    {LL.RecoveryBundleScreen.cloudSyncHint({ provider })}
                  </Text>
                </View>
                <Switch
                  value={settings.cloudSync}
                  onValueChange={(enabled) => {
                    handleSetCloudSync(enabled).catch(() => {});
                  }}
                  disabled={!settingsLoaded}
                  testID="recovery-bundle-cloud-sync-switch"
                />
              </View>
            ) : (
              <Text type="p3" style={styles.cloudHint}>
                {LL.RecoveryBundleScreen.cloudSyncNeedsPassword({ provider })}
              </Text>
            ))}
          {!cloudSeedBackupActive && (
            <Text type="p3" style={styles.cloudHint}>
              {LL.RecoveryBundleScreen.cloudFollowsSeedBackup({ provider })}
            </Text>
          )}
        </View>

        <View style={styles.bannerContainer}>
          <InfoBanner
            title={LL.RecoveryBundleScreen.exportWarningTitle()}
            icon="warning"
            iconColor="warning"
          >
            <Text type="p3">{LL.RecoveryBundleScreen.exportWarningMessage()}</Text>
          </InfoBanner>
        </View>

        <View style={styles.buttonsContainer}>
          <BlinkPrimaryButton
            title={LL.RecoveryBundleScreen.refreshNow()}
            loading={refreshing}
            onPress={handleRefresh}
            {...testProps('recovery-bundle-refresh')}
          />
          {cloudSyncEnabled && (
            <BlinkSecondaryButton
              title={LL.RecoveryBundleScreen.uploadToCloud({ provider })}
              loading={uploading}
              disabled={!hasBundle}
              onPress={handleCloudUpload}
              {...testProps('recovery-bundle-cloud-upload')}
            />
          )}
          <BlinkSecondaryButton
            title={LL.RecoveryBundleScreen.exportFile()}
            loading={sharing}
            disabled={!hasBundle}
            onPress={handleShare}
            {...testProps('recovery-bundle-share')}
          />
          <BlinkSecondaryButton
            title={LL.RecoveryBundleScreen.copyJson()}
            loading={copying}
            disabled={!hasBundle}
            onPress={handleCopy}
            {...testProps('recovery-bundle-copy')}
          />
        </View>
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(() => ({
  container: {
    flex: 1,
  },
  heroContainer: {
    paddingBottom: 10,
  },
  noteContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  modalBody: {
    textAlign: 'center',
  },
  statusContainer: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 4,
  },
  settingsContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  settingLabelContainer: {
    flex: 1,
    gap: 2,
  },
  bannerContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  buttonsContainer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  cloudHint: {
    textAlign: 'center',
    paddingHorizontal: 10,
  },
}));
