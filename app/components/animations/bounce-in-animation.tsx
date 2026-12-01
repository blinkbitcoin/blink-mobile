import { useEffect, useRef, useState } from 'react';
import {
  Easing,
  type SharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export const bounceInAnimation = ({
  scale,
  duration,
}: {
  scale: SharedValue<number>;
  duration: number;
}) => {
  scale.value = 0.88;
  scale.value = withSequence(
    withTiming(1.22, { duration, easing: Easing.out(Easing.quad) }),
    withSpring(1, { damping: 12, stiffness: 200 }),
  );
};

const resetBounceScale = (scale: SharedValue<number>) => {
  scale.value = 1;
};

export const useBounceInAnimation = ({
  isFocused,
  visible,
  scale,
  delay,
  duration,
}: {
  isFocused: boolean;
  visible: boolean;
  scale: SharedValue<number>;
  delay: number;
  duration: number;
}) => {
  const [rendered, setRendered] = useState(false);
  const [shownFor, setShownFor] = useState({ isFocused, visible });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevFocused = useRef(false);
  const prevVisible = useRef(false);

  // Any change of focus or visibility either hides the content or restarts the
  // bounce, and both begin from not rendered: reset during render.
  if (shownFor.isFocused !== isFocused || shownFor.visible !== visible) {
    setShownFor({ isFocused, visible });
    setRendered(false);
  }

  useEffect(() => {
    const screenJustFocused = !prevFocused.current && isFocused;
    const visibilityJustEnabled = !prevVisible.current && visible;
    const shouldStartBounce = isFocused && visible && (screenJustFocused || visibilityJustEnabled);

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!isFocused || !visible) {
      resetBounceScale(scale);
    }

    if (shouldStartBounce) {
      timerRef.current = setTimeout(() => {
        setRendered(true);
        bounceInAnimation({ scale, duration });
      }, delay);
    }

    prevFocused.current = isFocused;
    prevVisible.current = visible;

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [delay, duration, isFocused, scale, visible]);

  return rendered;
};
