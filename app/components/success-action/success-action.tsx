import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { type StyleProp, type TextStyle, View } from 'react-native';

import { FieldWithEvent } from './field-with-icon';

type SuccessActionComponentProps = {
  visible?: boolean;
  title: string;
  text?: string | null;
  subValue?: string;
  inlineSubValue?: boolean;
  titleStyle?: StyleProp<TextStyle>;
  onPress?: () => void;
};

/** The LNURL success-action tags (LUD-09); the app acts on AES, the rest mirror the spec. */
export enum SuccessActionTag {
  AES = 'aes',
  /** @public */
  MESSAGE = 'message',
  /** @public */
  URL = 'url',
}

export const SuccessActionComponent: React.FC<SuccessActionComponentProps> = ({
  visible,
  title,
  text,
  subValue,
  inlineSubValue,
  titleStyle,
  onPress,
}) => {
  const styles = useStyles();

  if (!visible || !text) {
    return null;
  }
  return (
    <View style={styles.fieldContainer}>
      <FieldWithEvent
        title={title}
        value={text}
        subValue={subValue}
        inlineSubValue={inlineSubValue}
        titleStyle={titleStyle}
        onPress={onPress}
      />
    </View>
  );
};
const useStyles = makeStyles(() => ({
  fieldContainer: {
    minWidth: '100%',
  },
}));
