import React from "react"
import { StyleSheet } from "react-native"
import { render, screen } from "@testing-library/react-native"
import { it } from "@jest/globals"
import { createTheme, ThemeProvider } from "@rn-vui/themed"

import { TabBarLabel } from "@app/navigation/tab-bar-label"
import { dark, light } from "@app/rne-theme/colors"
import { fonts } from "@app/rne-theme/fonts"
import { MAX_FONT_SIZE_MULTIPLIER } from "@app/rne-theme/text-scaling"

const renderLabel = (focused: boolean, mode: "light" | "dark" = "dark") =>
  render(
    <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
      <TabBarLabel color="tint" focused={focused}>
        Map
      </TabBarLabel>
    </ThemeProvider>,
  )

const labelStyle = () => StyleSheet.flatten(screen.getByText("Map").props.style)

describe("TabBarLabel", () => {
  it("is Paragraph 5/Regular: the regular face at 10/13, with no weight", () => {
    renderLabel(true)

    expect(labelStyle()).toMatchObject({
      fontFamily: fonts.regular,
      fontSize: 10,
      lineHeight: 13,
      marginTop: 5,
    })
    expect(labelStyle().fontWeight).toBeUndefined()
  })

  it("keeps one line and the app's font-size ceiling", () => {
    renderLabel(true)

    expect(screen.getByText("Map").props).toMatchObject({
      numberOfLines: 1,
      maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
    })
  })

  it("draws the selected tab's label in the navigator's tint", () => {
    renderLabel(true)

    expect(labelStyle().color).toBe("tint")
  })

  it.each([
    ["dark", dark],
    ["light", light],
  ] as const)(
    "draws an unselected label in textSecondary in %s mode, not the icon's tint",
    (mode, colors) => {
      renderLabel(false, mode)

      expect(labelStyle().color).toBe(colors.textSecondary)
    },
  )
})
