import React from "react"
import { StyleSheet } from "react-native"
import { renderHook } from "@testing-library/react-native"
import { it } from "@jest/globals"
import { createTheme, ThemeProvider } from "@rn-vui/themed"

import { BAR_HEIGHT, useBottomTabBarStyle } from "@app/navigation/bottom-tab-bar-style"
import { dark, light } from "@app/rne-theme/colors"

let mockBottomInset = 0
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, bottom: mockBottomInset, left: 0, right: 0 }),
}))

const renderBarStyle = (mode: "light" | "dark") =>
  StyleSheet.flatten(
    renderHook(() => useBottomTabBarStyle(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <ThemeProvider
          theme={createTheme({ lightColors: light, darkColors: dark, mode })}
        >
          {children}
        </ThemeProvider>
      ),
    }).result.current,
  )

describe("useBottomTabBarStyle", () => {
  it.each([0, 24, 34])(
    "is 73 tall plus the %ddp bottom inset, which goes below the content",
    (inset) => {
      mockBottomInset = inset

      const style = renderBarStyle("dark")

      expect(BAR_HEIGHT).toBe(73)
      expect(style.height).toBe(73 + inset)
      expect(style.paddingBottom).toBe(inset)
    },
  )

  // 1 border + 5.5 bar padding + the tab button's own 5 = 11.5 above the 50dp content,
  // and 73 - 11.5 - 50 = 11.5 below it.
  it("centres the 50dp tab content in the bar, with the border inside the padding", () => {
    const style = renderBarStyle("dark")

    expect(style.borderTopWidth).toBe(1)
    expect(Number(style.borderTopWidth) + Number(style.paddingTop) + 5).toBe(11.5)
    expect(style.paddingHorizontal).toBe(10)
  })

  it.each([
    ["dark", dark],
    ["light", light],
  ] as const)(
    "has a neutral top border and 12px top corners in %s mode",
    (mode, colors) => {
      const style = renderBarStyle(mode)

      expect(style.borderColor).toBe(colors.neutral)
      expect(style.backgroundColor).toBe(colors.backgroundDefault)
      expect(style.borderTopLeftRadius).toBe(12)
      expect(style.borderTopRightRadius).toBe(12)
      expect(style.borderBottomLeftRadius).toBeUndefined()
      expect(style.borderBottomRightRadius).toBeUndefined()
    },
  )

  // Without side borders, Android thins the top border to nothing around the corners.
  it("draws the border round the corners, with the side borders just off screen", () => {
    const style = renderBarStyle("dark")

    expect(style.borderLeftWidth).toBe(1)
    expect(style.borderRightWidth).toBe(1)
    expect(style.borderBottomWidth).toBeUndefined()
    expect(style.marginHorizontal).toBe(-1)
    expect(Number(style.marginHorizontal) + Number(style.borderLeftWidth)).toBe(0)
  })

  it("draws no shadow, overriding the navigator's Android elevation", () => {
    expect(renderBarStyle("dark").elevation).toBe(0)
  })
})
