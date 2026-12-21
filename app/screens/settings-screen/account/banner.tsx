/**
 * This component is the top banner on the settings screen
 * It shows the user their own username with a people icon
 * If the user isn't logged in, it shows Login or Create Account
 * Later on, this will support switching between accounts
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { TouchableWithoutFeedback } from 'react-native-gesture-handler';

import { GaloyIcon } from '@app/components/atomic/galoy-icon';
import { useEnhancedModePrompt } from '@app/components/enhanced-mode-prompt';
import { useRestrictedRegion } from '@app/components/restricted-region';
import { useSettingsScreenQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { AccountLevel, useLevel } from '@app/graphql/level-context';
import { useAppConfig, useClipboard } from '@app/hooks';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useLightningAddressGated } from '@app/self-custodial/hooks/use-lightning-address-gate';
import { useSelfCustodialAccountMode } from '@app/self-custodial/hooks/use-self-custodial-account-mode';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { AccountType } from '@app/types/wallet';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text, makeStyles, useTheme, Skeleton } from '@rn-vui/themed';

export const AccountBanner: React.FC = () => {
  const { activeAccount } = useAccountRegistry();

  if (activeAccount?.type === AccountType.SelfCustodial) {
    return <SelfCustodialAccountBanner />;
  }
  return <CustodialAccountBanner />;
};

const CustodialAccountBanner: React.FC = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const {
    appConfig: {
      galoyInstance: { lnAddressHostname },
    },
  } = useAppConfig();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { currentLevel } = useLevel();
  const isUserLoggedIn = currentLevel !== AccountLevel.NonAuth;
  const isAuthed = useIsAuthed();

  const { data, loading } = useSettingsScreenQuery({
    skip: !isAuthed,
    fetchPolicy: 'cache-first',
  });

  const hasUsername = Boolean(data?.me?.username);
  const lnAddress = `${data?.me?.username}@${lnAddressHostname}`;

  const usernameTitle = hasUsername ? lnAddress : LL.common.blinkUser();

  if (loading) return <Skeleton style={styles.outer} animation="pulse" />;

  return (
    <TouchableWithoutFeedback
      onPress={() =>
        !isUserLoggedIn &&
        navigation.reset({
          index: 0,
          routes: [{ name: 'getStarted' }],
        })
      }
    >
      <View style={styles.outer}>
        <View style={styles.iconContainer}>
          <AccountIcon size={25} />
        </View>
        <View style={styles.textContainer}>
          {/* The address shares the row with the subtitle, so it gets one line and a tail
              ellipsis; the logged-out sentence has no subtitle and keeps its room to wrap. */}
          <Text type="p2" numberOfLines={isUserLoggedIn ? 1 : undefined}>
            {isUserLoggedIn ? usernameTitle : LL.SettingsScreen.logInOrCreateAccount()}
          </Text>
          {isUserLoggedIn && (
            <Text type="p3" style={styles.subtitle}>
              {LL.SettingsScreen.custodialAccount()}
            </Text>
          )}
        </View>
      </View>
    </TouchableWithoutFeedback>
  );
};

const SelfCustodialAccountBanner: React.FC = () => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { lightningAddress } = useSelfCustodialWallet();
  const { copyToClipboard } = useClipboard();
  const isLightningAddressGated = useLightningAddressGated();
  const { isAnonMode } = useSelfCustodialAccountMode();
  const { promptEnhancedMode } = useEnhancedModePrompt();
  const { isRestrictedRegion, presentRestrictedRegionModal } = useRestrictedRegion();

  if (!lightningAddress) return null;

  /** Incognito cannot receive at all, so the address is labelled disabled and loses the
   *  copy affordance outright. A restricted region only dims it: that address stays valid
   *  and pays again the moment the user leaves the region. */
  const displayedAddress = isLightningAddressGated
    ? `${lightningAddress} ${LL.SettingsScreen.addressDisabled()}`
    : lightningAddress;

  /** The address is Blink-served, so copying is gated like every other served surface:
   *  the tap explains the block instead of handing out an address that cannot receive.
   *  Routed by mode, not by the gate: what is offered as a way out is mode-specific. */
  const handlePress = () => {
    if (isAnonMode) {
      promptEnhancedMode();
      return;
    }
    if (isRestrictedRegion) {
      presentRestrictedRegionModal();
      return;
    }
    copyToClipboard({
      content: lightningAddress,
      message: LL.GaloyAddressScreen.copiedLightningAddressToClipboard(),
    });
  };

  /** Wrapped like every other gated surface rather than merely dropping `onPress`: the
   *  wrapper is what swallows the touch, so the row stops playing a press animation it has
   *  nothing to answer with, and the tap explains the gate instead of doing nothing. */
  return (
    <TouchableOpacity onPress={handlePress} style={styles.outer}>
      <View style={styles.iconContainer}>
        <AccountIcon size={25} />
      </View>
      <View style={styles.textContainer}>
        <Text type="p2" numberOfLines={1} ellipsizeMode="middle">
          {displayedAddress}
        </Text>
        <Text type="p3" style={styles.subtitle}>
          {LL.SettingsScreen.nonCustodialAccount()}
        </Text>
      </View>
      {!isLightningAddressGated && (
        <View
          style={isRestrictedRegion && styles.gatedCopyIcon}
          {...testProps('account-banner-copy')}
        >
          <GaloyIcon name="copy-paste" size={20} color={colors.accent} />
        </View>
      )}
    </TouchableOpacity>
  );
};

export const AccountIcon: React.FC<{ size: number }> = ({ size }) => {
  const {
    theme: { colors },
  } = useTheme();
  return <GaloyIcon name="user" size={size} backgroundColor={colors.neutral} />;
};

const useStyles = makeStyles((theme) => ({
  outer: {
    minHeight: 70,
    padding: 4,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
  },
  switch: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconContainer: {
    backgroundColor: theme.colors.neutral,
    borderRadius: 100,
    padding: 3,
  },
  textContainer: {
    flex: 1,
    flexDirection: 'column',
  },
  subtitle: {
    color: theme.colors.textMuted,
  },
  gatedCopyIcon: {
    opacity: 0.5,
  },
}));
