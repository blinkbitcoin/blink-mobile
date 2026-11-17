import { radius } from '@app/rne-theme/radius';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';
import { BlinkIcon } from '../blink-icon';

type BlinkErrorBoxProps = {
  errorMessage: string;
  noIcon?: boolean;
};

export const BlinkErrorBox: React.FC<BlinkErrorBoxProps> = ({ errorMessage, noIcon }) => {
  const {
    theme: { colors, mode },
  } = useTheme();
  const styles = useStyles();

  const color = mode === 'light' ? colors.error : colors.textOnBackground;

  return (
    <View style={styles.container}>
      {!noIcon && <BlinkIcon name="warning" size={14} color={color} />}
      <Text style={styles.textContainer} type={'p3'} color={color}>
        {errorMessage}
      </Text>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.default,
    backgroundColor: colors.errorBackground,
    zIndex: 1,
  },
  textContainer: {
    overflow: 'hidden',
    marginLeft: 4,
    flex: 1,
  },
}));
