import React from "react"
import { StyleSheet, Text as RNText } from "react-native"

import { fonts } from "@app/rne-theme/fonts"
import { MAX_FONT_SIZE_MULTIPLIER } from "@app/rne-theme/text-scaling"
import { useTheme } from "@rn-vui/themed"

// Paragraph 5/Regular, 5 below the icon circle.
const styles = StyleSheet.create({
  label: {
    marginTop: 5,
    fontSize: 10,
    lineHeight: 13,
    fontFamily: fonts.regular,
    width: "100%",
    textAlign: "center",
  },
})

type TabBarLabelProps = { color: string; focused: boolean; children: string }

/**
 * The navigator gives the icon and the label one tint. An unselected tab draws its icon in
 * `textMuted` (the inactive tint) and its label a step stronger, in `textSecondary`; the
 * selected tab draws both in the active tint.
 */
export const TabBarLabel = ({ color, focused, children }: TabBarLabelProps) => {
  const {
    theme: { colors },
  } = useTheme()

  return (
    <RNText
      style={[styles.label, { color: focused ? color : colors.textSecondary }]}
      maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
      numberOfLines={1}
    >
      {children}
    </RNText>
  )
}

/**
 * The tab labels are drawn by the navigator's own Text, which the theme's ceiling never
 * reaches, and they sit in a bar of fixed height: at the largest OS text sizes they grow
 * out of it and clip to "Hom..", "Peop..". Rendering the label here is what lets them carry
 * the same ceiling as the rest of the app, and it replaces `tabBarLabelStyle`, which the
 * navigator only applies to the label it renders itself.
 *
 * Built once, so the option keeps one identity across renders rather than remounting
 * every label.
 */
export const renderTabBarLabel = (props: TabBarLabelProps) => <TabBarLabel {...props} />
