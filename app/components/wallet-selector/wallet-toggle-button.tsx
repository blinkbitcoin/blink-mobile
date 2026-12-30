import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import {
  ActivityIndicator,
  type StyleProp,
  TouchableHighlight,
  type ViewStyle,
} from 'react-native';
export type WalletToggleButtonProps = {
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

export const WalletToggleButton: React.FC<WalletToggleButtonProps> = ({
  loading,
  disabled,
  onPress,
  containerStyle,
  testID,
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const { LL } = useI18nContext();

  return (
    <TouchableHighlight
      style={[styles.button, containerStyle, disabled && styles.buttonDisabled]}
      disabled={disabled}
      onPress={onPress}
      underlayColor={colors.surfacePressed}
      accessibilityRole="button"
      accessibilityLabel={LL.Accessibility.swapAccounts()}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <BlinkIcon name="transfer" color={colors.accent} size={25} />
      )}
    </TouchableHighlight>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  button: {
    height: 50,
    width: 50,
    borderRadius: 50,
    backgroundColor: colors.neutral,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 3,
    elevation: 3,
  },
  buttonDisabled: {
    backgroundColor: colors.surfacePressed,
  },
}));
