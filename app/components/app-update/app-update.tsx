import { gql } from '@apollo/client';
import { VersionComponent } from '@app/components/version';
import { APP_STORE_LINK, PLAY_STORE_LINK } from '@app/config';
import { useDevScenario } from '@app/config/dev-scenario';
import { useMobileUpdateQuery } from '@app/graphql/generated';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { getBuildNumber } from 'react-native-device-info';
import Modal from 'react-native-modal';

import { isIos } from '../../utils/helper';
import { BlinkPrimaryButton } from '../atomic/blink-primary-button';
import { isUpdateAvailableOrRequired } from './app-update.logic';

gql`
  query mobileUpdate {
    mobileVersions {
      platform
      currentSupported
      minSupported
    }
  }
`;

const useStyles = makeStyles(() => ({
  bottom: {
    alignItems: 'center',
  },

  lightningText: {
    fontSize: 20,
    marginBottom: 12,
    textAlign: 'center',
  },

  versionComponent: { flex: 1, justifyContent: 'flex-end', marginVertical: 48 },
  main: { flex: 5, justifyContent: 'center' },
  button: { marginVertical: 12 },
}));

export const AppUpdate: React.FC = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();

  /**
   * The minimum supported build is a property of the Blink backend the app talks to, so
   * an account that does not talk to it has no version to be behind. Skipping keeps a
   * self-custodial home mount from firing a `no-cache` request whose answer it would
   * not act on.
   */
  const { isSelfCustodial } = useActiveWallet();
  const devScenario = useDevScenario();
  const { data, refetch } = useMobileUpdateQuery({
    skip: isSelfCustodial,
    fetchPolicy: 'no-cache',
  });

  React.useEffect(() => {
    if (__DEV__ && !isSelfCustodial && devScenario?.startsWith('home:update')) {
      void refetch();
    }
  }, [devScenario, isSelfCustodial, refetch]);

  const buildNumber = Number(getBuildNumber());
  const mobileVersions = data?.mobileVersions;

  const { available, required } = isUpdateAvailableOrRequired({
    buildNumber,
    mobileVersions,
    OS: Platform.OS,
  });

  const openInStore = async () => {
    if (isIos) {
      Linking.openURL(APP_STORE_LINK);
    } else {
      // TODO: differentiate between PlayStore and Huawei AppGallery
      Linking.openURL(PLAY_STORE_LINK);
    }
  };

  const linkUpgrade = () =>
    openInStore().catch((err) => {
      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when the store link fails to open
      console.log({ err }, 'error app link on link');
    });

  if (available) {
    return (
      <View style={styles.bottom}>
        <Pressable onPress={linkUpgrade}>
          <Text style={styles.lightningText}>{LL.HomeScreen.updateAvailable()}</Text>
        </Pressable>
      </View>
    );
  }

  return <AppUpdateModal isVisible={required} linkUpgrade={linkUpgrade} />;
};

export const AppUpdateModal = ({
  linkUpgrade,
  isVisible,
}: {
  linkUpgrade: () => void;
  isVisible: boolean;
}) => {
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();

  const styles = useStyles();

  return (
    <Modal isVisible={isVisible} backdropColor={colors.backgroundDefault} backdropOpacity={0.92}>
      <View style={styles.main}>
        <Text style={styles.lightningText}>{LL.AppUpdate.versionNotSupported()}</Text>
        <Text style={styles.lightningText}>{LL.AppUpdate.updateMandatory()}</Text>
        <BlinkPrimaryButton
          buttonStyle={styles.button}
          onPress={linkUpgrade}
          title={LL.AppUpdate.tapHereUpdate()}
        />
      </View>
      <View style={styles.versionComponent}>
        <VersionComponent />
      </View>
    </Modal>
  );
};
