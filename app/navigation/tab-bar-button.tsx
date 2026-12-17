import React from "react"
import { Pressable } from "react-native"

import { BottomTabBarButtonProps } from "@react-navigation/bottom-tabs"

/**
 * The navigator presses a tab through `PlatformPressable`, which always draws a ripple on
 * Android: with no radius it fills the whole tab, and it can't be switched off through
 * props, since the pressable sets a ripple colour of its own. By design the tabs give no
 * press feedback (blink-wip#2722); the selected circle is the only state they show. So
 * the tab renders a plain `Pressable`, and only the props that are the pressable's own
 * feedback (ripple, press colour and opacity, hover), the web link and the ref, which the
 * navigator doesn't set, are dropped.
 */
export const renderTabBarButton = ({
  android_ripple: _ripple,
  pressColor: _pressColor,
  pressOpacity: _pressOpacity,
  hoverEffect: _hoverEffect,
  href: _href,
  ref: _ref,
  onPress,
  ...props
}: BottomTabBarButtonProps) => <Pressable {...props} onPress={onPress} />
