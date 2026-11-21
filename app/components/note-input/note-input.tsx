import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { testProps } from '@app/utils/testProps';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useRef } from 'react';
import {
  type StyleProp,
  TextInput,
  type TextInputInstance,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';

import { BlinkIcon } from '../atomic/blink-icon';

export type NoteInputProps = {
  onBlur?: (() => void) | undefined;
  onChangeText?: ((text: string) => void) | undefined;
  value?: string | undefined;
  editable?: boolean | undefined;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
  iconSize?: number;
  fontSize?: number;
};

export const NoteInput: React.FC<NoteInputProps> = ({
  onChangeText,
  value,
  editable,
  onBlur,
  style,
  big = true,
  iconSize = 18,
  fontSize = 16,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles({ editable: Boolean(editable), big });
  const {
    theme: { colors },
  } = useTheme();
  const textInputRef = useRef<TextInputInstance>(null);

  const focusTextInput = () => {
    if (textInputRef.current) {
      textInputRef.current.focus();
    }
  };
  return (
    <View style={[styles.fieldBackground, style]}>
      <View style={styles.noteContainer}>
        <TextInput
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          {...testProps('add-note')}
          style={[styles.noteInput, { fontSize }]}
          placeholder={LL.NoteInput.addNote()}
          placeholderTextColor={colors.textOnBackground}
          onChangeText={onChangeText}
          onBlur={onBlur}
          value={value}
          editable={editable}
          selectTextOnFocus
          maxLength={500}
          ref={textInputRef}
        />
        <TouchableOpacity style={styles.noteIconContainer} onPress={focusTextInput}>
          <BlinkIcon name={'note'} size={iconSize} color={colors.accent} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const useStyles = makeStyles(
  ({ colors }, { editable, big }: { editable: boolean; big: boolean }) => ({
    fieldBackground: {
      flexDirection: 'row',
      borderStyle: 'solid',
      overflow: 'hidden',
      backgroundColor: colors.surfaceInteractive,
      paddingHorizontal: 10,
      borderRadius: radius.default,
      alignItems: 'center',
      minHeight: big ? 60 : 50,
      opacity: editable ? 1 : 0.5,
    },
    fieldContainer: {
      marginBottom: 12,
    },
    noteContainer: {
      flex: 1,
      flexDirection: 'row',
    },
    noteIconContainer: {
      justifyContent: 'center',
      alignItems: 'flex-start',
      paddingLeft: 20,
    },
    noteIcon: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    noteInput: {
      flex: 1,
      color: colors.textOnBackground,
      fontFamily: fonts.regular,
      lineHeight: 20,
    },
  }),
);
