import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkIconButton } from '@app/components/atomic/blink-icon-button/blink-icon-button';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { useAppConfig } from '@app/hooks';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import useLogout from '@app/hooks/use-logout';
import { useLogoutAndRoute } from '@app/hooks/use-logout-and-route';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { AccountType, DefaultAccountId } from '@app/types/wallet';
import { labelledTestProps } from '@app/utils/testProps';
import { toastShow } from '@app/utils/toast';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ListItem, makeStyles, Overlay, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import Modal from 'react-native-modal';

export const ProfileScreen: React.FC<ProfileProps> = ({
  identifier,
  token,
  nextProfileToken,
  selected,
  isFirstItem,
  hasUsername,
  lnAddressHostname,
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const { LL } = useI18nContext();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [switchLoading, setSwitchLoading] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  const { saveToken } = useAppConfig();
  const { logout } = useLogout();
  const { logoutAndRoute } = useLogoutAndRoute();
  const { accounts, activeAccount, setActiveAccountId } = useAccountRegistry();
  const isCurrentlyActive = selected && activeAccount?.type === AccountType.Custodial;

  const handleProfileSwitch = async (nextToken?: string) => {
    setSwitchLoading(true);
    await saveToken(nextToken || token);
    setActiveAccountId(DefaultAccountId.Custodial);

    setSwitchLoading(false);
    toastShow({
      type: 'success',
      message: LL.ProfileScreen.switchAccount(),
      LL,
    });
    /** Back to the Home already on the stack: `navigate` would push another one on top
     *  of this screen, and every switch would grow the stack by one. */
    navigation.popTo('Primary');
  };

  const fallbackSelfCustodial = accounts.find((a) => a.type === AccountType.SelfCustodial);

  type LogoutStrategy =
    | { kind: 'switchToOtherCustodial'; nextToken: string }
    | { kind: 'fallbackToSelfCustodial'; selfCustodialId: string }
    | { kind: 'resetToLaunch' }
    | { kind: 'removeInactive' };

  const resolveLogoutStrategy = (): LogoutStrategy => {
    if (!isCurrentlyActive) return { kind: 'removeInactive' };
    if (nextProfileToken) {
      return { kind: 'switchToOtherCustodial', nextToken: nextProfileToken };
    }
    if (fallbackSelfCustodial) {
      return {
        kind: 'fallbackToSelfCustodial',
        selfCustodialId: fallbackSelfCustodial.id,
      };
    }
    return { kind: 'resetToLaunch' };
  };

  const handleLogout = async () => {
    closeModal();
    setLogoutLoading(true);

    const strategy = resolveLogoutStrategy();

    switch (strategy.kind) {
      case 'switchToOtherCustodial':
        await logout({ stateToDefault: false, token });
        await handleProfileSwitch(strategy.nextToken);
        toastShow({
          type: 'success',
          message: LL.ProfileScreen.removedAccount({ identifier }),
          LL,
          privateValues: [identifier],
        });
        return;
      case 'fallbackToSelfCustodial':
        setActiveAccountId(strategy.selfCustodialId);
        await saveToken('');
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Primary' }] }));
        logout({ stateToDefault: false, token }).catch(() => {});
        return;
      case 'resetToLaunch':
        /** The only branch here that ends every session: the way out is the logout's to
         *  decide, because a lock kept over a wallet the device still stores is owed an
         *  answer before the landing screen can offer that wallet again. */
        await logoutAndRoute();
        return;
      case 'removeInactive':
        await logout({ stateToDefault: false, token });
        navigation.navigate('Primary');
    }
  };

  const closeModal = () => {
    setModalVisible(false);
  };

  const openModal = () => {
    setModalVisible(true);
  };

  const logoutModal = (
    <Modal
      animationOut="fadeOut"
      animationIn="fadeIn"
      isVisible={modalVisible}
      onBackdropPress={closeModal}
      backdropColor={colors.backgroundDefault}
      avoidKeyboard={true}
      backdropTransitionOutTiming={0}
    >
      <View style={styles.modalView}>
        <View style={styles.modalText}>
          <Text type="h1" bold>
            {LL.common.logout()}
          </Text>
          <Text type="h1" bold>
            {hasUsername ? `${identifier}@${lnAddressHostname}` : identifier}
          </Text>
          <Text type="h1" bold>
            {LL.ProfileScreen.fromThisDevice()}
          </Text>
        </View>
        <View style={styles.actionButtons}>
          <BlinkPrimaryButton
            title={LL.common.confirm()}
            onPress={async () => {
              await handleLogout();
              setLogoutLoading(false);
            }}
          />
          <BlinkSecondaryButton title={LL.common.cancel()} onPress={closeModal} />
        </View>
      </View>
    </Modal>
  );

  return (
    <>
      <TouchableOpacity
        onPress={() => handleProfileSwitch()}
        {...labelledTestProps(LL.AccountScreen.switchAccount())}
      >
        <ListItem
          bottomDivider
          containerStyle={[styles.listStyle, isFirstItem && styles.firstItem]}
        >
          {isCurrentlyActive ? (
            <BlinkIcon name="check-circle" size={20} color={colors.success} />
          ) : (
            <View style={styles.spacerStyle} />
          )}
          <ListItem.Content>
            <ListItem.Title>
              {hasUsername ? `${identifier}@${lnAddressHostname}` : identifier}
            </ListItem.Title>
            <Text type="p3" style={styles.subtitle}>
              {LL.AccountTypeSelectionScreen.custodialLabel()}
            </Text>
          </ListItem.Content>
          {logoutLoading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <BlinkIconButton
              accessibilityLabel={LL.common.close()}
              name="close"
              size="small"
              onPress={openModal}
              backgroundColor={colors.neutral}
            />
          )}
        </ListItem>
      </TouchableOpacity>
      <Overlay isVisible={switchLoading} overlayStyle={styles.overlayStyle}>
        <ActivityIndicator size={50} color={colors.accent} />
        <Text>{LL.AccountScreen.pleaseWait()}</Text>
      </Overlay>
      {logoutModal}
    </>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  listStyle: {
    borderBottomWidth: 2,
    borderColor: colors.surfaceInteractive,
    backgroundColor: colors.backgroundDefault,
  },
  firstItem: {
    marginTop: 0,
    borderTopWidth: 2,
  },
  overlayStyle: {
    backgroundColor: 'transparent',
    shadowColor: 'transparent',
  },
  spacerStyle: {
    width: 20,
  },
  subtitle: {
    color: colors.textMuted,
  },
  modalView: {
    marginHorizontal: 20,
    backgroundColor: colors.surfaceInteractive,
    padding: 20,
    borderRadius: radius.popup,
    display: 'flex',
    flexDirection: 'column',
    rowGap: 20,
  },
  actionButtons: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalText: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 2,
  },
}));
