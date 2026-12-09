import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { labelledTestProps } from '@app/utils/testProps';

import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Pressable } from 'react-native';

type ActionButtonProps = {
  label: string;
  icon: IconNamesType;
  onPress: () => void;
  accessibilityHint: string;
};

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  icon,
  onPress,
  accessibilityHint,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <Pressable
      {...labelledTestProps(label)}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
    >
      <Text style={styles.label}>{label}</Text>
      <BlinkIcon name={icon} size={16} color={colors.primary} />
    </Pressable>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 5,
    backgroundColor: colors.grey5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
  },
  pressed: {
    backgroundColor: colors.grey6,
  },
  label: {
    fontSize: 14,
    fontWeight: '400',
    color: colors.black,
  },
}));
