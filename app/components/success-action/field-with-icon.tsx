import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { labelledTestProps } from '@app/utils/testProps';
import { makeStyles, Text } from '@rn-vui/themed';
import { Linking, Pressable, type StyleProp, type TextStyle, View } from 'react-native';

type TTextWithUrl = {
  text: string;
  url?: string;
};

type FieldWithEventProps = {
  title: string;
  value: string;
  subValue?: string;
  /** Puts the sub value on the value's line, `$0.20 (21 SAT)`, instead of under it. */
  inlineSubValue?: boolean;
  titleStyle?: StyleProp<TextStyle>;
  /** Makes the whole row tappable, with no change to how it looks. */
  onPress?: () => void;
};

export const FieldWithEvent = ({
  title,
  value,
  subValue,
  inlineSubValue = false,
  titleStyle,
  onPress,
}: FieldWithEventProps) => {
  const styles = useStyles();
  const { LL } = useI18nContext();

  const handleTextWithUrl = (text: string): TTextWithUrl => {
    const regex = /(https?:\/\/[^\s]+)/i;
    const match = text.match(regex);
    if (match) {
      const url = match[0];
      const textWithoutURL = text.replace(url, '').trim();
      return { text: textWithoutURL, url };
    }
    return { text };
  };

  const textData = handleTextWithUrl(value);
  const { url } = textData;
  const showsInlineSubValue = inlineSubValue && Boolean(subValue);
  const valueText = showsInlineSubValue ? `${textData.text} (${subValue})`.trim() : textData.text;

  const Row = onPress ? Pressable : View;

  return (
    <Row
      style={styles.successActionFieldContainer}
      {...(onPress && { onPress, accessibilityRole: 'button', testID: `${title} row` })}
    >
      <Text style={[styles.titleFieldBackground, titleStyle]} type={'p3'}>
        {title}
      </Text>
      <View style={styles.fieldBackground}>
        <View>
          {valueText && (
            <Text style={styles.inputStyle} type={'p3'} bold>
              {valueText}
            </Text>
          )}
          {url && (
            <Text
              {...labelledTestProps(LL.ScanningQRCodeScreen.openLinkTitle())}
              style={[styles.inputStyle, styles.inputUrl]}
              onPress={() => Linking.openURL(url)}
              type={'p3'}
              bold
            >
              {url}
            </Text>
          )}
          {subValue && !showsInlineSubValue && (
            <Text
              type={'p3'}
              bold
              style={[styles.inputStyle, styles.subValueStyle]}
            >{`(${subValue})`}</Text>
          )}
        </View>
      </View>
    </Row>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  successActionFieldContainer: {
    flexDirection: 'row',
    overflow: 'hidden',
    alignItems: 'flex-start',
  },
  titleFieldBackground: {
    fontFamily: fonts.regular,
    fontStyle: 'normal',
    color: colors.textMuted,
    minWidth: 80,
  },
  fieldBackground: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    color: colors.textOnBackground,
  },
  inputStyle: {
    color: colors.textOnBackground,
    textAlign: 'right',
  },
  inputUrl: {
    color: colors.accent,
  },
  subValueStyle: {
    marginTop: 2,
  },
}));
