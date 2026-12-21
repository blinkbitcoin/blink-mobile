import * as React from 'react';
import { Linking, View } from 'react-native';
import Modal from 'react-native-modal';

import { radius } from '@app/rne-theme/radius';
import { useI18nContext } from '@app/i18n/i18n-react';
import { useCirclesCard } from '@app/screens/people-screen/circles/use-circles-card';
import { makeStyles, useTheme, Text } from '@rn-vui/themed';

import { GaloyIcon } from '../atomic/galoy-icon';
import { GaloyIconButton } from '../atomic/galoy-icon-button';
import { GaloyPrimaryButton } from '../atomic/galoy-primary-button';
import { GaloyToast } from '../galoy-toast';

const LEARN_MORE_PAGE_URL = 'https://sv24.adoptingbitcoin.org/';

type Props = {
  isVisible: boolean;
  setIsVisible: (isVisible: boolean) => void;
};

export const JuneChallengeModal: React.FC<Props> = ({ isVisible, setIsVisible }) => {
  const { LL } = useI18nContext();

  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  const acknowledgeModal = () => {
    setIsVisible(false);
  };

  const { ShareImg, share } = useCirclesCard();

  return (
    <Modal
      isVisible={isVisible}
      backdropOpacity={0.8}
      backdropTransitionOutTiming={0}
      backdropColor={colors.backgroundDefault}
      onBackdropPress={acknowledgeModal}
    >
      <View style={styles.modalCard}>
        <View style={styles.container}>
          <GaloyIconButton
            style={styles.cross}
            name="close"
            size="medium"
            onPress={acknowledgeModal}
          />
          <GaloyIcon style={styles.top} name="rank" size={40} color={colors.accent} />
          <Text type="h1" bold>
            {LL.Circles.juneChallenge.title()}
          </Text>
          <Text type="p1" style={styles.details}>
            {LL.Circles.juneChallenge.details()}
          </Text>
          {ShareImg}
          <GaloyPrimaryButton onPress={share} title={LL.Circles.shareCircles()} />
          <Text style={styles.reminder} type="p3">
            {LL.Circles.learnMore()}
            <Text
              style={styles.underline}
              color={colors.textDisabled}
              onPress={() => Linking.openURL(LEARN_MORE_PAGE_URL)}
            >
              {LEARN_MORE_PAGE_URL}
            </Text>
          </Text>
          {/* <Text style={styles.reminder} type="p3" color={colors.textDisabled}>
            {LL.Circles.connectOnSocial()}
            <Text
              style={styles.underline}
              color={colors.textDisabled}
              onPress={() => Linking.openURL(SOCIAL_LINK_TREE)}
            >
              {SOCIAL_LINK_TREE}
            </Text>
          </Text>
          <Text style={styles.reminder} type="p3">
            {LL.Circles.fullDetails()}
            <Text
              style={styles.underline}
              color={colors.textDisabled}
              onPress={() => Linking.openURL(CHALLENGE_PAGE_URL)}
            >
              {CHALLENGE_PAGE}
            </Text>
          </Text> */}
        </View>
      </View>
      <GaloyToast inModal />
    </Modal>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    paddingHorizontal: 12,
    display: 'flex',
    flexDirection: 'column',
    rowGap: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cross: {
    position: 'absolute',
    right: 20,
    top: -10,
  },
  top: { marginTop: 40 },
  modalCard: {
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.popup,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 30,
  },
  details: {
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  reminder: {
    textAlign: 'center',
    paddingHorizontal: 20,
    color: colors.textMuted,
  },
  underline: {
    textDecorationLine: 'underline',
  },
  containerData: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
