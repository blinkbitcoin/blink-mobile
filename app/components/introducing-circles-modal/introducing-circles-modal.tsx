import { useApolloClient } from '@apollo/client/react';
import { setIntroducingCirclesModalShown } from '@app/graphql/client-only-query';
import { useIntroducingCirclesModalShownQuery } from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useEffect } from 'react';
import { View } from 'react-native';
import Modal from 'react-native-modal';

import { BlinkIcon } from '../atomic/blink-icon';
import { BlinkIconButton } from '../atomic/blink-icon-button';
import { BlinkPrimaryButton } from '../atomic/blink-primary-button';

type Props = {
  isVisible: boolean;
  setIsVisible: (isVisible: boolean) => void;
};

export const IntroducingCirclesModal: React.FC<Props> = ({ isVisible, setIsVisible }) => {
  const { LL } = useI18nContext();

  const client = useApolloClient();
  const { data } = useIntroducingCirclesModalShownQuery();
  useEffect(() => {
    if (!data?.introducingCirclesModalShown) {
      setIsVisible(true);
      setIntroducingCirclesModalShown(client);
    }
  }, [data, client, setIsVisible]);

  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  const acknowledgeModal = () => {
    setIsVisible(false);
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
        <View style={styles.containerStyle}>
          <View style={styles.cross}>
            <BlinkIconButton
              accessibilityLabel={LL.common.close()}
              name="close"
              size="medium"
              onPress={acknowledgeModal}
            />
          </View>
          <BlinkIcon accessible={false} name="people" color={colors.accent} size={50} />
          <View style={styles.cardTitleContainer}>
            <Text type="h1" bold>
              {LL.Circles.introducingCircles()}
            </Text>
            <Text style={styles.textCenter} type="p1">
              {LL.Circles.circlesExplainer()}
            </Text>
          </View>
          <View style={styles.cardActionsContainer}>
            <View>
              <BlinkPrimaryButton title={LL.Circles.viewMyCircles()} onPress={acknowledgeModal} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  containerStyle: {
    padding: 20,
    display: 'flex',
    flexDirection: 'column',
    rowGap: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  peopleIcon: {
    color: colors.accent,
  },
  cross: {
    position: 'absolute',
    top: -20,
    right: 20,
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
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    rowGap: 10,
    paddingHorizontal: 10,
  },
  cardActionsContainer: {
    flexDirection: 'column',
  },
  textCenter: {
    textAlign: 'center',
  },
}));
