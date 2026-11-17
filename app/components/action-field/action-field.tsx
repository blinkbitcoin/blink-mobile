import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { radius } from '@app/rne-theme/radius';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { TouchableOpacity, View } from 'react-native';

const PLACEHOLDER = '—';

type ActionFieldProps = {
  value?: string | null;
  onAction?: () => void;
  icon: IconNamesType;
  label?: string;
  /** What pressing does, for screen readers; without it they read the shown value. */
  accessibilityLabel?: string;
  testID?: string;
};

export const ActionField: React.FC<ActionFieldProps> = ({
  value = PLACEHOLDER,
  onAction,
  icon,
  label,
  accessibilityLabel,
  testID,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const hasValue = value !== null && value !== undefined && value !== PLACEHOLDER;
  const iconColor = hasValue ? colors.accent : colors.textDisabled;

  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TouchableOpacity
        onPress={hasValue ? onAction : undefined}
        disabled={!hasValue}
        style={styles.valueContainer}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !hasValue }}
      >
        <Text style={styles.value}>{value ?? PLACEHOLDER}</Text>
        <View style={styles.actionButton}>
          <BlinkIcon name={icon} size={20} color={iconColor} />
        </View>
      </TouchableOpacity>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    gap: groupTitleGap,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'Source Sans Pro',
    fontWeight: '400',
    lineHeight: 20,
  },
  valueContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    height: 50,
    paddingHorizontal: 10,
  },
  value: {
    color: colors.textOnBackground,
    fontSize: 16,
    fontFamily: 'Source Sans Pro',
    fontWeight: '400',
    lineHeight: 22,
    flex: 1,
  },
  actionButton: {
    paddingVertical: 8,
  },
}));
