import { BOOT_START_MS } from '@app/utils/boot-clock';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { hide as hideBootSplash } from 'react-native-bootsplash';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AnimatedBlinkLogo } from '../animated-blink-logo';

/** The mark alone holds until this long after launch, then the logo opens. If the app
 *  draws its first frame later than this, the logo opens as soon as it does. */
const MARK_HOLD_MS = 800;
/** The splash stays at least this long after launch, so the logo opens in full whenever
 *  the first frame lands on time. A later first frame lets a ready app cut the opening
 *  short rather than wait for it. */
const MIN_SPLASH_MS = 2000;
/** As long as the native splash fade it replaces, so the reveal costs nothing new. */
const REVEAL_FADE_MS = 220;
/** Lets the fade's last UI-thread frame land before the overlay unmounts. */
const REVEAL_UNMOUNT_SLACK_MS = 50;
/** Puts the mark at 66dp, the size of the native splash mark it takes over from. */
const LOGO_WIDTH = 284;
/** Once the app is ready, how long to wait for the launch screen to route away. */
const ROUTE_WAIT_CAP_MS = 1000;

const SPLASH_BACKGROUND = '#000000';

/** Android only: iOS is ready well before MIN_SPLASH_MS, so any hold there would make
 *  launch slower. iOS keeps the native full-logo splash and hides it as soon as the app
 *  is ready, as before. */
export const isBootSplashAnimated = Platform.OS === 'android';

/**
 * The reveal waits for three things: the app being ready (navigation up and the cold-start
 * gate released, the old moment the native splash hid), the launch screen having routed
 * on, so the logo-only launch screen never flashes between the two, and MIN_SPLASH_MS
 * having passed since launch.
 */
let isAppReady = false;
let hasRouted = false;
let hasMinSplashPassed = false;
let onRevealable: (() => void) | null = null;

const notifyIfRevealable = () => {
  if (isAppReady && hasRouted && hasMinSplashPassed) onRevealable?.();
};

const markMinSplashPassed = () => {
  hasMinSplashPassed = true;
  notifyIfRevealable();
};

export const markBootAppReady = () => {
  if (isAppReady) return;
  isAppReady = true;
  if (!isBootSplashAnimated) {
    hideBootSplash({ fade: true });
    return;
  }
  setTimeout(markBootRouted, ROUTE_WAIT_CAP_MS);
  notifyIfRevealable();
};

export const markBootRouted = () => {
  if (hasRouted) return;
  hasRouted = true;
  notifyIfRevealable();
};

/**
 * Takes over from the native splash on the app's first frame, drawing the same picture,
 * so the logo can move while the app keeps loading underneath. Mounted above every
 * provider, so nothing it needs is still loading.
 */
export const BootSplashOverlay: React.FC = () => {
  const [untilOpenMs] = useState(() => Math.max(0, BOOT_START_MS + MARK_HOLD_MS - Date.now()));
  const [isRevealing, setIsRevealing] = useState(false);
  const [isGone, setIsGone] = useState(false);
  const opacity = useSharedValue(1);

  /** Timed from launch rather than from the animation finishing, so an interrupted or
   *  late animation can never keep the splash up. */
  useEffect(() => {
    const timer = setTimeout(
      markMinSplashPassed,
      Math.max(0, BOOT_START_MS + MIN_SPLASH_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, []);

  /** Stops taking touches as the fade starts, and unmounts on a timer rather than on the
   *  fade's callback, so a missed callback can never leave an invisible layer on top. */
  useEffect(() => {
    onRevealable = () => {
      onRevealable = null;
      setIsRevealing(true);
      opacity.value = withTiming(0, { duration: REVEAL_FADE_MS });
      setTimeout(() => setIsGone(true), REVEAL_FADE_MS + REVEAL_UNMOUNT_SLACK_MS);
    };
    notifyIfRevealable();
    return () => {
      onRevealable = null;
    };
  }, [opacity]);

  /** Hidden a frame after layout, once this has painted the same picture beneath it. */
  const handleLayout = useCallback(() => {
    requestAnimationFrame(() => hideBootSplash());
  }, []);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (isGone) return null;

  return (
    <Animated.View
      style={[styles.overlay, fadeStyle]}
      pointerEvents={isRevealing ? 'none' : 'auto'}
      onLayout={handleLayout}
    >
      <AnimatedBlinkLogo width={LOGO_WIDTH} delayMs={untilOpenMs} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: SPLASH_BACKGROUND,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
