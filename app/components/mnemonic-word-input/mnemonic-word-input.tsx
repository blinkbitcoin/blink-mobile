import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { TextInput, type TextInputInstance, View } from 'react-native';

import { BlinkIcon } from '../atomic/blink-icon';

type MnemonicWordInputProps = {
  index: number;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onFocus: () => void;
  correct?: boolean;
  wrong?: boolean;
  testID?: string;
};

export type MnemonicWordInputHandle = {
  focus: () => void;
};

export const MnemonicWordInput = forwardRef<MnemonicWordInputHandle, MnemonicWordInputProps>(
  ({ index, value, placeholder, onChangeText, onFocus, correct, wrong, testID }, ref) => {
    const styles = useStyles();
    const {
      theme: { colors },
    } = useTheme();
    const inputRef = useRef<TextInputInstance | null>(null);

    useImperativeHandle(ref, () => ({
      focus: () => inputRef.current?.focus(),
    }));

    return (
      <View style={[styles.container, correct && styles.correct, wrong && styles.error]}>
        {/* Always mounted, fixed width: the row's layout must not depend on the input's
         *  content, or the first keystroke reflows the field under the user's finger. */}
        <Text style={[styles.wordNumber, value.trim().length === 0 && styles.wordNumberHidden]}>
          {index + 1}.
        </Text>
        <TextInput
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          ref={inputRef}
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="visible-password"
          {...testProps(testID ?? `word-input-${index}`)}
        />
        <BlinkIcon name="pencil" size={16} color={colors.accent} />
      </View>
    );
  },
);

MnemonicWordInput.displayName = 'MnemonicWordInput';

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    borderWidth: 1,
    borderColor: colors.transparent,
    minHeight: 50,
    paddingHorizontal: 14,
    gap: 12,
  },
  /** The number and the input share one typeface and no lineHeight override, so both
   *  center on the same baseline; lineHeight on an iOS TextInput anchors glyphs
   *  differently than on a Text and the two drift apart. */
  wordNumber: {
    width: 24,
    fontSize: 14,
    color: colors.textMuted,
  },
  wordNumberHidden: {
    opacity: 0,
  },
  correct: {
    borderColor: colors.success,
  },
  error: {
    borderColor: colors.error,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textOnBackground,
  },
}));
