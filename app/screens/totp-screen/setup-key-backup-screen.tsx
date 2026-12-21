import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { SettingItemRow } from '@app/components/card-screen';
import { IconHero } from '@app/components/icon-hero';
import { StepLayout } from '@app/components/step-layout';
import { CopySecretComponent } from '@app/components/totp-export';
import { useScreenSecurity } from '@app/hooks/use-screen-security';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { useHardwareBackGuard } from '@app/screens/account-migration/hooks/use-hardware-back-guard';
import { testProps } from '@app/utils/testProps';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback } from 'react';
import { View } from 'react-native';
import { useSetupKeyBackup } from './hooks/use-setup-key-backup';

const OPTION_ICON_SIZE = 20;

/**
 * Follows a valid code: the authenticator is already on, and this is the one chance to
 * keep its setup key somewhere other than this phone. Every option is optional, and I've
 * saved it moves on whether or not one was used.
 */
export const SetupKeyBackupScreen: React.FC = () => {
  /** The key is on screen: no screenshot, recording or app-switcher snapshot of it. */
  useScreenSecurity();
  /** The one chance to keep the key: the system back, an edge swipe away with gesture
   *  navigation, does nothing here, as the iOS swipe does not. The header's arrow still
   *  leaves. */
  useHardwareBackGuard(undefined);
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'totpRegistrationBackup'>>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'totpRegistrationBackup'>>();
  const { saveToPasswordManager, canRaiseSaveSheet, reportManualCopy } = useSetupKeyBackup(params);
  /** Says what the row does: a save where the system takes the key, a share where the
   *  user picks their password manager from the share sheet. */
  const passwordManagerTitle = canRaiseSaveSheet
    ? LL.AuthenticatorOnboarding.saveToPasswordManager()
    : LL.AuthenticatorOnboarding.shareToPasswordManager();

  /** The done screen takes this one's place: once the user says the key is kept, no way
   *  back from there shows it again. */
  const handleSaved = useCallback(() => {
    navigation.replace('totpRegistrationDone');
  }, [navigation]);

  return (
    <StepLayout
      footer={
        <BlinkPrimaryButton
          title={LL.AuthenticatorOnboarding.savedIt()}
          onPress={handleSaved}
          {...testProps('setup-key-backup-saved')}
        />
      }
    >
      <IconHero
        icon="key-outline"
        iconColor={colors.success}
        title={LL.AuthenticatorOnboarding.backupTitle()}
        subtitle={
          <Text type="p3" style={styles.description}>
            {LL.AuthenticatorOnboarding.backupDescription()}
          </Text>
        }
      />
      <View style={styles.body}>
        <View style={styles.option}>
          <SettingItemRow
            leftIcon="key-outline"
            leftIconSize={OPTION_ICON_SIZE}
            title={passwordManagerTitle}
            onPress={saveToPasswordManager}
          />
        </View>
        <View style={styles.manualCopy}>
          <Text type="p3" style={styles.manualCopyLabel}>
            {LL.AuthenticatorOnboarding.copyForManualBackup()}
          </Text>
          <CopySecretComponent secret={params.secret} onCopy={reportManualCopy} />
        </View>
      </View>
    </StepLayout>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  description: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
  body: {
    marginTop: 30,
    marginHorizontal: 20,
    gap: 20,
  },
  /** The card's surface sits behind the row, so the row's own pressed shade shows. */
  option: {
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    overflow: 'hidden',
  },
  manualCopy: {
    gap: groupTitleGap,
  },
  manualCopyLabel: {
    color: colors.textSecondary,
    lineHeight: 20,
  },
}));
