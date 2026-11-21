import { fonts } from '@app/rne-theme/fonts';
import { makeStyles, Text } from '@rn-vui/themed';
import type React from 'react';
import type { StyleProp, TextStyle } from 'react-native';

type TagHandler = {
  style?: StyleProp<TextStyle>;
  onPress?: () => void;
};

type RichTextProps = {
  text: string;
  tags?: Record<string, TagHandler>;
  style?: StyleProp<TextStyle>;
};

const SPLIT_PATTERN = /(<\w+>.*?<\/\w+>)/g;
const TAG_PATTERN = /^<(\w+)>(.*)<\/\1>$/;

export const RichText: React.FC<RichTextProps> = ({ text, tags, style }) => {
  const styles = useStyles();

  const allTags: Record<string, TagHandler> = {
    bold: { style: styles.bold },
    link: { style: styles.link },
    ...tags,
  };

  const parts = text.split(SPLIT_PATTERN).map((part, i) => {
    const match = part.match(TAG_PATTERN);
    if (!match) return part;

    const [, tag, inner] = match;
    const handler = allTags[tag];
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: split segments have no stable identity (repeats are allowed); a new key would change React's reconciliation
      <Text key={i} style={handler?.style} onPress={handler?.onPress}>
        {inner}
      </Text>
    );
  });

  return <Text style={[styles.body, style]}>{parts}</Text>;
};

const useStyles = makeStyles(({ colors }) => ({
  body: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  bold: {
    fontFamily: fonts.bold,
    color: colors.textOnBackground,
  },
  link: {
    textDecorationLine: 'underline',
    color: colors.textOnBackground,
  },
}));
