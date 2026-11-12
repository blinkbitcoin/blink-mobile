import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import {
  ActivityIndicator,
  type Insets,
  Pressable,
  type PressableProps,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

import {
  BlinkIcon,
  circleDiameterThatContainsSquare,
  type IconNamesType,
  type IconWeight,
} from '../blink-icon/blink-icon';

/**
 * A screen reader needs a name for the button: its visible text, or, for an icon on its
 * own, an accessibilityLabel. The type requires one of the two.
 */
type ButtonName =
  | { text: string; accessibilityLabel?: string }
  | { text?: undefined; accessibilityLabel: string };

export type BlinkIconButtonProps = {
  name: IconNamesType;
  size: 'small' | 'medium' | 'large' | number;
  iconSize?: number;
  iconOnly?: boolean;
  color?: string;
  backgroundColor?: string;
  loading?: boolean;
  weight?: IconWeight;
  /** Padding round the icon, in dp, for a button without text: the box, and so the touch
   *  target, is the icon plus this padding. It is the button's real footprint, so a touch
   *  anywhere in it lands, inside a native header item too. Callers keep the icon in place
   *  with their own (positive) margins. It replaces `hitSlop`, which past the parent is
   *  drawn by the touchables inspector but never receives a touch. */
  touchPadding?: number | Insets;
} & ButtonName;

const sizeMapping = {
  small: 16,
  medium: 24,
  large: 36,
};

const touchBoxStyle = (contentSize: number, padding: number | Insets): ViewStyle => {
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0,
  } = typeof padding === 'number'
    ? { top: padding, right: padding, bottom: padding, left: padding }
    : padding;

  return {
    width: contentSize + left + right,
    height: contentSize + top + bottom,
    paddingTop: top,
    paddingRight: right,
    paddingBottom: bottom,
    paddingLeft: left,
  };
};

export const BlinkIconButton = ({
  size,
  name,
  iconSize,
  text,
  iconOnly,
  disabled,
  color,
  backgroundColor,
  loading,
  weight,
  touchPadding,
  ...remainingProps
}: BlinkIconButtonProps & PressableProps) => {
  const {
    theme: { colors },
  } = useTheme();

  const isDisabled = disabled || loading;

  const isNumericSize = typeof size === 'number';
  const resolvedIconSize = iconSize ?? (isNumericSize ? size : sizeMapping[size]);
  const iconContainerSize = isNumericSize
    ? size
    : circleDiameterThatContainsSquare(resolvedIconSize);

  const styles = useStyles({
    iconContainerSize,
    isDisabled: Boolean(isDisabled),
    isIconOnly: Boolean(iconOnly),
    customBg: backgroundColor,
  });

  const iconProps = (pressed: boolean, iconOnly: boolean, disabled: boolean) => {
    switch (true) {
      case iconOnly && disabled:
        return {
          opacity: 0.7,
          color: color || colors.accent,
          backgroundColor: colors.transparent,
        };
      case iconOnly && pressed:
        return {
          opacity: 0.7,
          color: color || colors.accent,
          backgroundColor: backgroundColor || colors.neutral,
        };
      case iconOnly && !pressed:
        return {
          color: color || colors.accent,
          backgroundColor: colors.transparent,
        };
      case !iconOnly && disabled:
        return {
          opacity: 0.7,
          color: color || colors.accent,
          backgroundColor: backgroundColor || colors.neutral,
        };
      case !iconOnly && pressed:
        return {
          opacity: 0.7,
          color: color || colors.accent,
          backgroundColor: backgroundColor || colors.neutral,
        };
      case !iconOnly && !pressed:
        return {
          color: color || colors.accent,
          backgroundColor: backgroundColor || colors.neutral,
        };
      default:
        return {};
    }
  };

  const testPropId = text || name;

  const callerStyle = remainingProps.style;
  const touchArea =
    !text && touchPadding !== undefined && typeof callerStyle !== 'function'
      ? [callerStyle, touchBoxStyle(iconContainerSize, touchPadding)]
      : undefined;

  return (
    <Pressable
      hitSlop={text || touchArea ? 0 : iconContainerSize / 2}
      style={text ? styles.pressableWithText : styles.pressableWithIcon}
      disabled={isDisabled}
      accessibilityRole="button"
      {...testProps(testPropId)}
      {...remainingProps}
      {...(touchArea && { style: touchArea })}
    >
      {({ pressed }) => {
        const resolvedProps = iconProps(pressed, Boolean(iconOnly), Boolean(isDisabled));

        return (
          <>
            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size={resolvedIconSize} color={resolvedProps.color} />
              </View>
            ) : (
              <BlinkIcon
                name={name}
                size={resolvedIconSize}
                containerSize={isNumericSize ? size : undefined}
                weight={weight}
                {...resolvedProps}
              />
            )}
            {text && (
              <Text numberOfLines={1} style={styles.label}>
                {text}
              </Text>
            )}
          </>
        );
      }}
    </Pressable>
  );
};

export const BlinkEditButton = ({ disabled, ...remainingProps }: PressableProps) => {
  const {
    theme: { colors },
  } = useTheme();
  const pressableStyle = ({ pressed }: { pressed: boolean }): StyleProp<ViewStyle> => {
    return {
      width: 32,
      height: 32,
      borderRadius: 8,
      opacity: disabled ? 0.7 : 1,
      backgroundColor: pressed ? colors.neutral : colors.surfaceInteractive,
      alignItems: 'center',
      justifyContent: 'center',
    };
  };

  return (
    <Pressable {...remainingProps} hitSlop={16} style={pressableStyle} disabled={disabled}>
      {({ pressed }) => (
        <BlinkIcon name="pencil" size={20} color={colors.accent} opacity={pressed ? 0.7 : 1} />
      )}
    </Pressable>
  );
};

type StyleProps = {
  iconContainerSize: number;
  isDisabled: boolean;
  isIconOnly: boolean;
  customBg?: string;
};

const useStyles = makeStyles(
  ({ colors }, { iconContainerSize, isDisabled, isIconOnly, customBg }: StyleProps) => ({
    pressableWithText: {
      alignItems: 'center',
    },
    pressableWithIcon: {
      width: iconContainerSize,
      height: iconContainerSize,
    },
    loadingContainer: {
      width: iconContainerSize,
      height: iconContainerSize,
      borderRadius: iconContainerSize / 2,
      backgroundColor: isIconOnly ? colors.transparent : customBg || colors.neutral,
      opacity: 0.7,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: {
      marginTop: 8,
      opacity: isDisabled ? 0.7 : 1,
      textAlign: 'center',
      fontSize: 11,
    },
  }),
);
