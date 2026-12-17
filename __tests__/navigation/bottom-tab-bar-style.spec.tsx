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

const renderBarStyle = (mode: "light" | "dark", options?: { overContent?: boolean }) =>
  StyleSheet.flatten(
    renderHook(() => useBottomTabBarStyle(options), {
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

      expect(style.borderTopColor).toBe(colors.neutral)
      expect(style.backgroundColor).toBe(colors.backgroundDefault)
      expect(style.borderTopLeftRadius).toBe(12)
      expect(style.borderTopRightRadius).toBe(12)
      expect(style.borderBottomLeftRadius).toBeUndefined()
      expect(style.borderBottomRightRadius).toBeUndefined()
    },
  )

  it("draws no shadow, overriding the navigator's Android elevation", () => {
    expect(renderBarStyle("dark").elevation).toBe(0)
  })

  it("stays in the layout below the screen by default", () => {
    expect(renderBarStyle("dark").position).toBeUndefined()
  })

  it("lies over the screen with overContent, keeping the rest of its style", () => {
    expect(renderBarStyle("dark", { overContent: true })).toEqual({
      ...renderBarStyle("dark"),
      position: "absolute",
    })
  })
})
