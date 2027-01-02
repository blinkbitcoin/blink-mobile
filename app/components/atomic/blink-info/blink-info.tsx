import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';

import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';

type BlinkInfoProps = {
  highlight?: boolean;
  isWarning?: boolean;
  children: ReactNode;
};

export const BlinkInfo: React.FC<BlinkInfoProps> = ({ children, isWarning }) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles({ isWarning });

  return (
    <View style={styles.container}>
      <View style={styles.verticalLine} />
      <View style={styles.infoContainer}>
        <Text
          style={styles.textContainer}
          type={'p3'}
          // oxlint-disable-next-line color-tokens/no-legacy -- blue5 has no replacement token yet (design to decide); move it over once it has one
          color={isWarning ? colors.warning : colors.blue5}
        >
          {children}
        </Text>
      </View>
    </View>
  );
};

type StyleProps = {
  isWarning?: boolean;
};

const useStyles = makeStyles(({ colors }, props: StyleProps) => ({
  container: {
    flexDirection: 'row',
  },
  infoContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderTopRightRadius: radius.default,
    borderBottomRightRadius: radius.default,
    ...staticSurface(colors),
  },
  verticalLine: {
    width: 3,
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    // oxlint-disable-next-line color-tokens/no-legacy -- blue5 has no replacement token yet (design to decide); move it over once it has one
    backgroundColor: props.isWarning ? colors.warning : colors.blue5,
    height: '100%',
  },
  textContainer: {
    overflow: 'hidden',
  },
}));
