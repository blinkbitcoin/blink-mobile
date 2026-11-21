import { fonts } from '@app/rne-theme/fonts';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Pressable, View } from 'react-native';

import { BlinkIcon } from '../atomic/blink-icon';

type CheckboxRowProps = {
  label: string;
  isChecked: boolean;
  onPress: () => void;
  centered?: boolean;
  disabled?: boolean;
  testID?: string;
};

export const CheckboxRow: React.FC<CheckboxRowProps> = ({
  label,
  isChecked,
  onPress,
  centered,
  disabled,
  testID,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <Pressable
      disabled={disabled}
      style={[styles.container, centered && styles.centered, disabled && styles.disabled]}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isChecked }}
      testID={testID}
    >
      <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
        {isChecked && <BlinkIcon name="check" size={14} color={colors.textOnAccent} />}
      </View>
      <Text style={[styles.label, centered && styles.labelCentered]}>{label}</Text>
    </Pressable>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.textDisabled,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  label: {
    flex: 1,
    color: colors.textOnBackground,
    fontSize: 14,
    fontFamily: fonts.regular,
    lineHeight: 20,
  },
  centered: {
    alignSelf: 'center',
  },
  labelCentered: {
    flex: 0,
  },
  disabled: {
    opacity: 0.5,
  },
}));
