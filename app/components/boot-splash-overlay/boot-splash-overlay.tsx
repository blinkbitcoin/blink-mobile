import React, { useCallback, useEffect, useState } from "react"
import { StyleSheet } from "react-native"
import RNBootSplash from "react-native-bootsplash"
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"

import { BOOT_START_MS } from "@app/utils/boot-clock"

import { AnimatedBlinkLogo } from "../animated-blink-logo"

/** The mark alone holds until this long after launch, then the logo opens. If the app
 *  draws its first frame later than this, the logo opens as soon as it does. */
const MARK_HOLD_MS = 800
/** The splash stays at least this long after launch, so the logo always opens in full. */
const MIN_SPLASH_MS = 2000
/** The open logo stays at least this long, for when the first frame came late. */
const OPEN_LOGO_HOLD_MS = 300
/** As long as the native splash fade it replaces, so the reveal costs nothing new. */
const REVEAL_FADE_MS = 220
/** Puts the mark at 66dp, the size of the native splash mark it takes over from. */
const LOGO_WIDTH = 284
/** Once the app is ready, how long to wait for the launch screen to route away. */
const ROUTE_WAIT_CAP_MS = 1000

const SPLASH_BACKGROUND = "#000000"
const LOGO_INK = "#FFFFFF"

/**
 * The reveal waits for three things: the app being ready (navigation up and the cold-start
 * gate released, the old moment the native splash hid), the launch screen having routed
 * on, so the logo-only launch screen never flashes between the two, and the logo having
 * opened and been seen, at least MIN_SPLASH_MS after launch.
 */
let isAppReady = false
let hasRouted = false
let hasLogoBeenSeen = false
let onRevealable: (() => void) | null = null

const notifyIfRevealable = () => {
  if (isAppReady && hasRouted && hasLogoBeenSeen) onRevealable?.()
}

const markLogoSeen = () => {
  hasLogoBeenSeen = true
  notifyIfRevealable()
}

export const markBootAppReady = () => {
  if (isAppReady) return
  isAppReady = true
  setTimeout(markBootRouted, ROUTE_WAIT_CAP_MS)
  notifyIfRevealable()
}

export const markBootRouted = () => {
  if (hasRouted) return
  hasRouted = true
  notifyIfRevealable()
}

/**
 * Takes over from the native splash on the app's first frame, drawing the same picture,
 * so the logo can move while the app keeps loading underneath. Mounted above every
 * provider, so nothing it needs is still loading.
 */
export const BootSplashOverlay: React.FC = () => {
  const [isOpening, setIsOpening] = useState(false)
  const [isGone, setIsGone] = useState(false)
  const opacity = useSharedValue(1)

  useEffect(() => {
    const untilOpen = Math.max(0, BOOT_START_MS + MARK_HOLD_MS - Date.now())
    const timer = setTimeout(() => setIsOpening(true), untilOpen)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    onRevealable = () => {
      onRevealable = null
      opacity.value = withTiming(0, { duration: REVEAL_FADE_MS }, (done) => {
        if (done) runOnJS(setIsGone)(true)
      })
    }
    notifyIfRevealable()
    return () => {
      onRevealable = null
    }
  }, [opacity])

  /** Hidden a frame after layout, once this has painted the same picture beneath it. */
  const handleLayout = useCallback(() => {
    requestAnimationFrame(() => RNBootSplash.hide())
  }, [])

  const handleLogoOpened = useCallback(() => {
    const untilSeen = Math.max(
      OPEN_LOGO_HOLD_MS,
      BOOT_START_MS + MIN_SPLASH_MS - Date.now(),
    )
    setTimeout(markLogoSeen, untilSeen)
  }, [])

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }))

  if (isGone) return null

  return (
    <Animated.View style={[styles.overlay, fadeStyle]} onLayout={handleLayout}>
      <AnimatedBlinkLogo
        width={LOGO_WIDTH}
        color={LOGO_INK}
        play={isOpening}
        onOpened={handleLogoOpened}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: SPLASH_BACKGROUND,
    justifyContent: "center",
    alignItems: "center",
  },
})
