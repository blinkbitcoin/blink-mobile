import { fonts } from '@app/rne-theme/fonts';
import { makeStyles, Text } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

import { BlinkIcon, type IconNamesType } from '../atomic/blink-icon';

type IconHeroProps = {
  icon: IconNamesType;
  iconColor: string;
  title: string;
  subtitle?: React.ReactNode;
  /**
   * Caps the title, for a screen whose title is one unbreakable thing — a lightning
   * address — rather than a sentence. Left open otherwise, so a heading still wraps.
   */
  titleLines?: number;
};

export const IconHero: React.FC<IconHeroProps> = ({
  icon,
  iconColor,
  title,
  subtitle,
  titleLines,
}) => {
  const styles = useStyles();

  const isPlainTextSubtitle = typeof subtitle === 'string';
  /** An empty string skips the subtitle Text entirely, so it never adds a blank line. */
  const hasVisibleTextSubtitle = isPlainTextSubtitle && subtitle.length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        <BlinkIcon name={icon} size={34} color={iconColor} />
      </View>
      <View style={styles.textContainer}>
        <Text style={styles.title} numberOfLines={titleLines} ellipsizeMode="middle">
          {title}
        </Text>
        {hasVisibleTextSubtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        {isPlainTextSubtitle ? null : subtitle}
      </View>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 40,
    gap: 14,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceInteractive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: fonts.bold,
    textAlign: 'center',
    width: '100%',
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
}));
