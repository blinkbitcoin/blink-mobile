import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import {
  getTimeLeft,
  JUNE_1_2024_12_AM_UTC_MINUS_6,
  MAY_1_2024_12_AM_UTC_MINUS_6,
} from '@app/utils/date';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { BlinkIcon } from '../atomic/blink-icon';
import { PressableCard } from '../pressable-card';
import { MayChallengeModal } from './modal';

export const MayChallengeCard: React.FC = () => {
  const [modalIsOpen, setModalIsOpen] = useState(false);
  const openModal = () => setModalIsOpen(true);

  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const { LL } = useI18nContext();

  const [countDown, setCountDown] = useState(
    getTimeLeft({
      after: MAY_1_2024_12_AM_UTC_MINUS_6,
      until: JUNE_1_2024_12_AM_UTC_MINUS_6,
    }),
  );

  // The time the visibility window is checked against, read at mount and on every tick
  const [currentTime, setCurrentTime] = useState(Date.now);

  useEffect(() => {
    const dateNow = Date.now();
    if (dateNow > JUNE_1_2024_12_AM_UTC_MINUS_6) return;

    const t = setInterval(() => {
      setCurrentTime(Date.now());
      setCountDown(
        getTimeLeft({
          after: MAY_1_2024_12_AM_UTC_MINUS_6,
          until: JUNE_1_2024_12_AM_UTC_MINUS_6,
        }),
      );
    }, 1000);

    return () => clearInterval(t);
  }, [setCountDown]);

  if (currentTime > JUNE_1_2024_12_AM_UTC_MINUS_6 || currentTime < MAY_1_2024_12_AM_UTC_MINUS_6)
    return null;

  return (
    <PressableCard onPress={openModal}>
      <MayChallengeModal isVisible={modalIsOpen} setIsVisible={setModalIsOpen} />
      <View style={styles.card}>
        <View style={styles.textContainer}>
          <View style={styles.beside}>
            <Text type="p1" bold>
              {LL.Circles.mayChallenge.title()}
            </Text>
            <Text color={colors.textDisabled}>{countDown}</Text>
          </View>
          <Text type="p2">{LL.Circles.mayChallenge.description()}</Text>
        </View>
        <View>
          <BlinkIcon color={colors.accent} size={28} name="rank" />
        </View>
      </View>
    </PressableCard>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  card: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
  },
  textContainer: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    rowGap: 6,
  },
  beside: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
}));
