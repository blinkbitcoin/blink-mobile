import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { fonts } from '@app/rne-theme/fonts';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

type AvatarInitialProps = {
  name: string;
  size?: number;
};

export const AvatarInitial: React.FC<AvatarInitialProps> = ({ name, size = 52 }) => {
  const styles = useStyles({ size });
  const {
    theme: { colors },
  } = useTheme();
  const initial = name.trim().charAt(0).toUpperCase();
  const accessibilityLabel = initial ? `Initial ${initial} for ${name}` : 'User icon';

  return (
    <View style={styles.container} accessible accessibilityLabel={accessibilityLabel}>
      {initial ? (
        <Text style={styles.text} accessible={false}>
          {initial}
        </Text>
      ) : (
        <BlinkIcon name="user" size={size * 0.5} color={colors.accent} />
      )}
    </View>
  );
};

type StyleProps = {
  size: number;
};

const useStyles = makeStyles(({ colors }, { size }: StyleProps) => ({
  container: {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: colors.surfaceInteractive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: colors.accent,
    fontSize: size * 0.65,
    fontFamily: fonts.bold,
    lineHeight: size * 0.87,
  },
}));
