import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { BlinkIcon } from '../atomic/blink-icon';

type PasswordInputProps = {
  label: string;
  /** What a screen reader calls the field, which has the visible `label` right above it. */
  accessibilityLabel?: string;
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
};

export const PasswordInput: React.FC<PasswordInputProps> = ({
  label,
  accessibilityLabel = label,
  value,
  onChangeText,
  onBlur,
  placeholder,
  error,
  disabled = false,
}) => {
  const [secure, setSecure] = useState(true);
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputContainer}>
        <TextInput
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onBlur={onBlur}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={accessibilityLabel}
          secureTextEntry={secure}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled}
        />
        <Pressable
          onPress={() => setSecure((prev) => !prev)}
          style={styles.eyeButton}
          accessibilityLabel={
            secure ? LL.Accessibility.showPassword() : LL.Accessibility.hidePassword()
          }
        >
          <BlinkIcon name={secure ? 'eye' : 'eye-slash'} size={16} color={colors.accent} />
        </Pressable>
      </View>
      <View style={styles.errorRow}>
        {error ? (
          <>
            <BlinkIcon accessible={false} name="warning-circle" size={12} color={colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </>
        ) : null}
      </View>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {},
  label: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: groupTitleGap,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    minHeight: 50,
    paddingLeft: 14,
    paddingRight: 10,
  },
  input: {
    fontFamily: fonts.regular,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textOnBackground,
    paddingVertical: 5,
  },
  eyeButton: {
    padding: 8,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 16,
  },
  errorText: {
    fontSize: 12,
    color: colors.error,
  },
}));
