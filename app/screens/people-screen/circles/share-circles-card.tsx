import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { PressableCard } from '@app/components/pressable-card';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { makeStyles, Text } from '@rn-vui/themed';
import { View } from 'react-native';

import { useCirclesCard } from './use-circles-card';

export const ShareCircles = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();

  const { ShareImg, share } = useCirclesCard();

  return (
    <>
      {ShareImg}
      <PressableCard onPress={share}>
        <View style={styles.container}>
          <Text type="p1">{LL.Circles.shareCircles()}</Text>
          <View style={styles.iconContainer}>
            <BlinkIconButton
              accessibilityLabel={LL.Circles.shareCircles()}
              name="share"
              size="medium"
              iconOnly
              onPress={share}
            />
          </View>
        </View>
      </PressableCard>
    </>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    backgroundColor: colors.surfaceInteractive,
    display: 'flex',
    flexDirection: 'row',
    borderRadius: radius.default,
    padding: 12,
    columnGap: 4,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconContainer: {
    display: 'flex',
    flexDirection: 'row',
    columnGap: 10,
  },
}));
