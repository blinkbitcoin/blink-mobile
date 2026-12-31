import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, useTheme } from '@rn-vui/themed';
import React from 'react';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const TRACK_WIDTH = 51;
const TRACK_HEIGHT = 31;
const THUMB_SIZE = 27;
const THUMB_OFFSET = 2;
const ANIMATION_DURATION = 150;
const HIT_SLOP = 0;

type SwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  style?: ViewStyle;
  testID?: string;
  accessibilityLabel?: string;
};

export const Switch: React.FC<SwitchProps> = ({
  value,
  onValueChange,
  disabled = false,
  style,
  testID,
  accessibilityLabel,
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const styles = useStyles();

  const progress = useSharedValue(value ? 1 : 0);
  const skipNextAnimationRef = React.useRef(false);

  /** On the press itself, not its start: a touch dragged away to cancel changes
   *  nothing, and a screen reader's activation, which only presses, does. */
  const handlePress = () => {
    if (!disabled) {
      skipNextAnimationRef.current = true;
      progress.value = withTiming(value ? 0 : 1, { duration: ANIMATION_DURATION });
      onValueChange(!value);
    }
  };

  React.useEffect(() => {
    if (skipNextAnimationRef.current) {
      skipNextAnimationRef.current = false;
      return;
    }
    progress.value = withTiming(value ? 1 : 0, { duration: ANIMATION_DURATION });
  }, [value, progress]);

  const animatedTrackStyle = useAnimatedStyle(() => {
    const backgroundColor = interpolateColor(
      progress.value,
      [0, 1],
      [colors.neutral, colors.accent],
    );
    return {
      backgroundColor,
    };
  });

  const animatedThumbStyle = useAnimatedStyle(() => {
    const translateX = progress.value * (TRACK_WIDTH - THUMB_SIZE - THUMB_OFFSET * 2);
    return {
      transform: [{ translateX }],
    };
  });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? LL.common.switch()}
      accessibilityState={{ checked: value, disabled }}
      onPress={handlePress}
      hitSlop={HIT_SLOP}
      disabled={disabled}
      style={style}
      testID={testID}
    >
      <Animated.View style={[styles.track, animatedTrackStyle, disabled && styles.trackDisabled]}>
        <Animated.View style={[styles.thumb, animatedThumbStyle]} />
      </Animated.View>
    </Pressable>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    justifyContent: 'center',
    paddingHorizontal: THUMB_OFFSET,
  },
  trackDisabled: {
    opacity: 0.5,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: colors.staticWhite,
    shadowColor: colors.staticBlack,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 2.5,
    elevation: 4,
  },
}));
