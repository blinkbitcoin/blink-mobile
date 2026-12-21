import {
  BlinkIcon,
  circleDiameterThatContainsSquare,
  type IconNamesType,
} from '@app/components/atomic/blink-icon';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

export interface Feature {
  icon: IconNamesType;
  title: string;
}

interface FeatureItemProps {
  feature: Feature;
}

export const FeatureItem: React.FC<FeatureItemProps> = ({ feature }) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  return (
    <View style={styles.featureContainer}>
      <BlinkIcon
        accessible={false}
        name={feature.icon}
        // oxlint-disable-next-line color-tokens/no-static -- black icon on the accent fill in both modes
        color={colors.staticBlack}
        backgroundColor={colors.accent}
        style={styles.iconStyle}
        size={19}
      />
      <Text type="p2" style={styles.title}>
        {feature.title}
      </Text>
    </View>
  );
};

const useStyles = makeStyles(() => {
  const containerSize = circleDiameterThatContainsSquare(22);

  return {
    featureContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 15,
    },
    iconStyle: {
      borderRadius: containerSize / 2,
      width: containerSize,
      height: containerSize,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      flex: 1,
    },
  };
});
