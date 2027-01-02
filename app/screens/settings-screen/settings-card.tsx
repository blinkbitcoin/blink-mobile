import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { type Colors, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Pressable, View } from 'react-native';

type ThemeColor = keyof Colors;

type SettingsCardProps = {
  icon?: IconNamesType;
  title: string;
  description: string;
  onPress: () => void;
  borderColor?: ThemeColor;
  iconColor?: ThemeColor;
  titleColor?: ThemeColor;
  /** `row` takes the Figma row's measures: a 16 chevron, 14 between the text and it, 10
   *  on the right and 18 lines with no gap between them. The default keeps the card's. */
  density?: 'card' | 'row';
};

export const SettingsCard: React.FC<SettingsCardProps> = ({
  icon,
  title,
  description,
  onPress,
  borderColor,
  iconColor,
  titleColor,
  density = 'card',
}) => {
  const {
    theme: { colors },
  } = useTheme();

  const resolvedBorder = borderColor ? String(colors[borderColor]) : undefined;
  const resolvedIcon = iconColor ? String(colors[iconColor]) : String(colors.textMuted);
  const resolvedTitle = titleColor ? String(colors[titleColor]) : undefined;

  const styles = useStyles({ borderColor: resolvedBorder, isRow: density === 'row' });

  return (
    <Pressable style={styles.container} onPress={onPress}>
      <View style={styles.content}>
        {icon && <BlinkIcon name={icon} size={20} color={resolvedIcon} />}
        <View style={styles.textContainer}>
          <Text style={[styles.title, resolvedTitle ? { color: resolvedTitle } : null]}>
            {title}
          </Text>
          <Text style={styles.description}>{description}</Text>
        </View>
        <BlinkIcon
          name="caret-right"
          size={density === 'row' ? 16 : 20}
          color={String(colors.accent)}
        />
      </View>
    </Pressable>
  );
};

type StyleProps = { borderColor?: string; isRow: boolean };

const useStyles = makeStyles(({ colors }, { borderColor, isRow }: StyleProps) => ({
  container: {
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
    padding: 14,
    paddingRight: isRow ? 10 : 14,
    borderWidth: borderColor ? 1 : 0,
    borderColor: borderColor ?? 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: isRow ? 14 : 16,
  },
  textContainer: {
    flex: 1,
    gap: isRow ? 0 : 2,
  },
  title: {
    fontSize: 14,
    fontFamily: fonts.bold,
    lineHeight: isRow ? 18 : 20,
    color: colors.textOnBackground,
  },
  description: {
    fontSize: 14,
    fontFamily: fonts.regular,
    lineHeight: isRow ? 18 : 20,
    color: colors.textOnBackground,
  },
}));
