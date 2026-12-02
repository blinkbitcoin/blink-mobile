import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

export type WarningBannerProps = {
  children: React.ReactNode;
  numberOfLines?: number;
};

export const WarningBanner: React.FC<WarningBannerProps> = ({ children, numberOfLines }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <View style={styles.container}>
      <BlinkIcon name="warning" size={18} color={colors.warning} />
      <Text type="p3" style={styles.text} numberOfLines={numberOfLines} ellipsizeMode="tail">
        {children}
      </Text>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    columnGap: 4,
  },
  text: {
    color: colors.warning,
    flex: 1,
  },
}));
