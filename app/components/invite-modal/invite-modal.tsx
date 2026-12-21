import { gql } from '@apollo/client';
import Logo from '@app/assets/logo/blink-logo-icon.png';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { getInviteLink } from '@app/config/appinfo';
import { useInviteQuery } from '@app/graphql/generated';
import { useClipboard } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { PeopleStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { reportError } from '@app/utils/error-logging';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { Alert, Platform, Share, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Modal from 'react-native-modal';
import QRCode from 'react-native-qrcode-svg';

import { BlinkIconButton } from '../atomic/blink-icon-button';
import { BlinkToast } from '../blink-toast';
import { PressableCard } from '../pressable-card';

type Props = {
  isVisible: boolean;
  setIsVisible: (isVisible: boolean) => void;
};

gql`
  query invite {
    me {
      id
      username
    }
  }
`;

export const InviteModal: React.FC<Props> = ({ isVisible, setIsVisible }) => {
  const { LL } = useI18nContext();
  const { copyToClipboard } = useClipboard();

  const { data } = useInviteQuery();

  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  const navigation = useNavigation<NativeStackNavigationProp<PeopleStackParamList>>();

  const acknowledgeModal = () => {
    setIsVisible(false);
  };

  const { scale } = useWindowDimensions();
  const getQrSize = () => {
    if (Platform.OS === 'android') {
      if (scale > 3) {
        return 195;
      }
    }
    return 280;
  };

  const inviteLink = getInviteLink(data?.me?.username);

  const handleCopyToClipboard = () => {
    copyToClipboard({
      content: inviteLink,
      message: LL.Circles.copiedInviteLink(),
    });
  };

  const share = async () => {
    try {
      const result = await Share.share({ message: inviteLink });

      if (result.action === Share.sharedAction) {
        if (result.activityType) {
          // shared with activity type of result.activityType
        } else {
          // shared
        }
      } else if (result.action === Share.dismissedAction) {
        // dismissed
      }
    } catch (err) {
      if (err instanceof Error) {
        reportError('invite-modal', err);
        Alert.alert(err.message);
      }
    }
  };

  return (
    <Modal
      isVisible={isVisible}
      backdropOpacity={0.8}
      backdropColor={colors.backgroundDefault}
      backdropTransitionOutTiming={0}
      onBackdropPress={acknowledgeModal}
    >
      <View style={styles.modalCard}>
        <View style={styles.container}>
          <View style={styles.cardTitleContainer}>
            <Text type="h1" bold>
              {LL.Circles.inviteFriendToBlink()}
            </Text>
            <View style={styles.cross}>
              <BlinkIconButton
                accessibilityLabel={LL.common.close()}
                name="close"
                size="medium"
                onPress={acknowledgeModal}
              />
            </View>
          </View>
          <PressableCard
            onPress={handleCopyToClipboard}
            accessibilityLabel={LL.Accessibility.copyInviteLink()}
          >
            <View style={styles.qrCard}>
              <QRCode
                size={getQrSize()}
                value={inviteLink}
                logoBackgroundColor="white"
                ecl={'M'}
                logo={Logo}
                logoSize={60}
                logoBorderRadius={10}
              />
            </View>
          </PressableCard>

          <View style={styles.qrMetadata}>
            <Text type="p3">{inviteLink}</Text>
          </View>

          <View style={styles.actions}>
            <View style={styles.copyContainer}>
              <TouchableOpacity onPress={handleCopyToClipboard}>
                <Text color={colors.textMuted}>
                  <BlinkIcon name="copy-paste" size={16} color={colors.textMuted} />
                  <Text> </Text>
                  {LL.PeopleScreen.copy()}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.shareContainer}>
              <TouchableOpacity onPress={share}>
                <Text color={colors.textMuted}>
                  <BlinkIcon name="share" size={16} color={colors.textMuted} />
                  <Text> </Text>
                  {LL.Circles.share()}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.cardBodyContainer}>
            <Text type="p2" style={styles.textCenter}>
              {LL.Circles.circlesGrowingSatsExplainer.your()}{' '}
              <Text
                style={styles.underline}
                onPress={() => {
                  setIsVisible(false);
                  navigation.navigate('circlesDashboard');
                }}
              >
                {LL.Circles.titleBlinkCircles()}
              </Text>{' '}
              {LL.Circles.circlesGrowingSatsExplainer.grow()}
            </Text>
          </View>
        </View>
      </View>
      <BlinkToast inModal />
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
  cross: {},
  qrCard: {
    backgroundColor: colors.staticWhite,
    padding: 20,
    borderRadius: radius.default,
  },
  modalCard: {
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.popup,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 30,
  },
  cardTitleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    width: '100%',
    alignItems: 'center',
    columnGap: 20,
  },
  cardBodyContainer: {
    marginBottom: 16,
    paddingHorizontal: 20,
  },
  textCenter: {
    textAlign: 'center',
  },
  qrMetadata: {
    marginTop: -10,
  },
  actions: {
    marginTop: -10,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 20,
  },
  copyContainer: {
    flex: 2,
    marginLeft: 10,
  },
  shareContainer: {
    flex: 2,
    alignItems: 'flex-end',
    marginRight: 10,
  },
  underline: {
    textDecorationLine: 'underline',
  },
}));
