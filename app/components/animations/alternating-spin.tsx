import { useCallback, useRef } from 'react';
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

// Writes the shared value outside the hook, like bounceInAnimation does, so the
// hook never mutates a value it got from useSharedValue.
const spinTo = ({
  rotation,
  target,
  duration,
}: {
  rotation: SharedValue<number>;
  target: number;
  duration: number;
}) => {
  rotation.value = withTiming(target, {
    duration,
    easing: Easing.bezier(0.42, 0, 0.58, 1),
  });
};

export const useAlternatingSpin = (duration = 200) => {
  const rotation = useSharedValue(0);
  const target = useRef(0);
  const direction = useRef(1);

  const triggerSpin = useCallback(() => {
    cancelAnimation(rotation);
    target.current += 360 * direction.current;
    direction.current = -direction.current;
    spinTo({ rotation, target: target.current, duration });
  }, [duration, rotation]);

  const spinStyle = useAnimatedStyle(
    () => ({
      transform: [{ rotate: `${rotation.value}deg` }],
    }),
    [rotation],
  );

  return { triggerSpin, spinStyle };
};
