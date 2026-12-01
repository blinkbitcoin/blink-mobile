import React, { PropsWithChildren } from "react"
import { renderHook } from "@testing-library/react-native"
import { createTheme, ThemeProvider } from "@rn-vui/themed"

import { light, dark } from "@app/rne-theme/colors"
import { useSharedStepStyles } from "@app/screens/card-screen/order-card-screens/steps/shared-styles"

const wrapperFor = (mode: "light" | "dark") => {
  const ThemeWrapper = ({ children }: PropsWithChildren) => (
    <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
      {children}
    </ThemeProvider>
  )
  return ThemeWrapper
}

describe("useSharedStepStyles", () => {
  it("returns the shared step layout styles", () => {
    const { result } = renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor("light"),
    })

    expect(result.current.section).toEqual({ gap: 3 })
    expect(result.current.settingsGroupContainer).toEqual({
      marginTop: 0,
      borderRadius: 8,
    })
    expect(result.current.dividerStyle).toEqual({ marginHorizontal: 22 })
  })

  it("uses the light theme black for section titles in light mode", () => {
    const { result } = renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor("light"),
    })

    expect(result.current.sectionTitle).toEqual({
      color: light.black,
      fontSize: 14,
      fontFamily: "Source Sans Pro",
      fontWeight: "400",
      lineHeight: 20,
    })
    expect(result.current.sectionTitle.color).toBe("#000000")
  })

  it("uses the dark theme black for section titles in dark mode", () => {
    const { result } = renderHook(() => useSharedStepStyles(), {
      wrapper: wrapperFor("dark"),
    })

    expect(result.current.sectionTitle.color).toBe(dark.black)
    expect(result.current.sectionTitle.color).toBe("#FFFFFF")
  })
})
