import React from "react"
import { Appearance, StatusBar } from "react-native"
import { render } from "@testing-library/react-native"

import { GaloyThemeProvider } from "@app/components/galoy-theme-provider"
import type { ThemePreference } from "@app/store/persistent-state/theme-preference"

const mockThemePreference = { current: "light" as ThemePreference }

jest.mock("@app/hooks/use-effective-theme", () => ({
  useEffectiveTheme: () => ({ theme: mockThemePreference.current, setTheme: jest.fn() }),
}))

const baseBarStyle = () =>
  render(<GaloyThemeProvider>{null}</GaloyThemeProvider>)
    .UNSAFE_queryAllByType(StatusBar)
    .map((bar) => bar.props.barStyle)

describe("GaloyThemeProvider base status bar", () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("uses dark icons in the light theme", () => {
    mockThemePreference.current = "light"
    expect(baseBarStyle()).toEqual(["dark-content"])
  })

  it("uses light icons in the dark theme", () => {
    mockThemePreference.current = "dark"
    expect(baseBarStyle()).toEqual(["light-content"])
  })

  it("follows the system scheme when the theme is set by the system", () => {
    mockThemePreference.current = "system"
    jest.spyOn(Appearance, "getColorScheme").mockReturnValue("dark")
    expect(baseBarStyle()).toEqual(["light-content"])
  })
})
