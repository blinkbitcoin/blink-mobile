import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { labelledTestProps, testProps } from '@app/utils/testProps';
import { makeStyles, Skeleton, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

type Props = {
  title: string;
  subtitle?: string;
  subtitleShorter?: boolean;
  leftBlinkIcon?: IconNamesType | React.ReactElement;
  rightIcon?: IconNamesType | null | React.ReactElement;
  extraComponentBesideTitle?: React.ReactElement;
  action: (() => void | Promise<void>) | null;
  rightIconAction?: () => void | Promise<void>;
  /** The screen reader's name for the right icon, when it does something the row does not. */
  rightIconLabel?: string;
  loading?: boolean;
  spinner?: boolean;
  expanded?: boolean;
};

export const SettingsRow: React.FC<Props> = ({
  title,
  subtitle,
  subtitleShorter,
  leftBlinkIcon,
  rightIcon = '',
  action,
  rightIconAction = action,
  rightIconLabel,
  extraComponentBesideTitle = <></>,
  loading,
  spinner,
  expanded = false,
}) => {
  const [hovering, setHovering] = useState(false);
  const styles = useStyles({ hovering });
  const {
    theme: { colors },
  } = useTheme();

  if (loading) return <Skeleton style={styles.container} animation="pulse" />;
  if (spinner)
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator />
      </View>
    );

  // A right icon that only repeats the row's action is part of the row, not a second button;
  // without an icon there is nothing to name.
  const hasOwnRightAction = Boolean(rightIconAction) && rightIconAction !== action;
  const defaultIcon: IconNamesType = expanded ? 'caret-down' : 'caret-right';
  const hasLeftIcon = Boolean(leftBlinkIcon);
  const LeftIcon =
    hasLeftIcon &&
    leftBlinkIcon &&
    (typeof leftBlinkIcon === 'string' ? (
      <BlinkIcon accessible={false} name={leftBlinkIcon as IconNamesType} size={20} />
    ) : (
      leftBlinkIcon
    ));
  const RightIcon =
    rightIcon !== null &&
    (typeof rightIcon === 'string' ? (
      <BlinkIcon
        accessible={false}
        name={(rightIcon as IconNamesType) || defaultIcon}
        size={20}
        color={colors.accent}
      />
    ) : (
      rightIcon
    ));

  return (
    <Pressable
      onPressIn={action ? () => setHovering(true) : () => {}}
      onPressOut={action ? () => setHovering(false) : () => {}}
      onPress={action ? action : undefined}
      {...labelledTestProps(title)}
    >
      <View style={[styles.container, styles.spacing]}>
        <View style={[styles.container, styles.spacing, styles.internalContainer]}>
          {LeftIcon}
          <View>
            <View style={styles.sidetoside}>
              <Text type="p2" numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
                {title}
              </Text>
              <Text>{extraComponentBesideTitle}</Text>
            </View>
            {subtitle && (
              <Text type={subtitleShorter ? 'p4' : 'p3'} ellipsizeMode="tail" numberOfLines={1}>
                {subtitle}
              </Text>
            )}
          </View>
        </View>
        <Pressable
          onPress={rightIconAction ? rightIconAction : undefined}
          {...testProps(`${title}-right`)}
          {...(hasOwnRightAction && RightIcon
            ? { accessibilityRole: 'button', accessibilityLabel: rightIconLabel }
            : { accessible: false })}
        >
          <View style={styles.rightActionTouchArea}>{RightIcon}</View>
        </Pressable>
      </View>
    </Pressable>
  );
};

const useStyles = makeStyles(({ colors }, { hovering }: { hovering: boolean }) => ({
  container: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 16,
    backgroundColor: hovering ? colors.neutral : undefined,
    minHeight: 58,
  },
  spacing: {
    paddingHorizontal: 8,
    paddingRight: 0,
  },
  center: {
    justifyContent: 'space-around',
  },
  rightActionTouchArea: {
    paddingVertical: 17,
    paddingLeft: 14,
    paddingRight: 10,
    position: 'relative',
  },
  sidetoside: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 5,
  },
  internalContainer: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingRight: 18,
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
  },
}));
