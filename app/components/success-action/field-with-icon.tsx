import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { labelledTestProps } from '@app/utils/testProps';
import { makeStyles, Text } from '@rn-vui/themed';
import { Linking, View } from 'react-native';

type TTextWithUrl = {
  text: string;
  url?: string;
};

type FieldWithEventProps = {
  title: string;
  value: string;
  subValue?: string;
};

export const FieldWithEvent = ({ title, value, subValue }: FieldWithEventProps) => {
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

  return (
    <View style={styles.successActionFieldContainer}>
      <Text style={styles.titleFieldBackground} type={'p3'}>
        {title}
      </Text>
      <View style={styles.fieldBackground}>
        <View>
          {textData.text && (
            <Text style={styles.inputStyle} type={'p3'} bold>
              {textData.text}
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
          {subValue && (
            <Text
              type={'p3'}
              bold
              style={[styles.inputStyle, styles.subValueStyle]}
            >{`(${subValue})`}</Text>
          )}
        </View>
      </View>
    </View>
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
