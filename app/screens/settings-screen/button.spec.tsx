import React from "react"
import { StyleSheet } from "react-native"
import { fireEvent, render, screen } from "@testing-library/react-native"

import { ThemeProvider, createTheme } from "@rn-vui/themed"

import { dark, light } from "@app/rne-theme/colors"
import { SettingsButton } from "@app/screens/settings-screen/button"

const theme = createTheme({ lightColors: light, darkColors: dark, mode: "light" })

type Variant = "warning" | "danger" | "critical"

const renderButton = (variant: Variant, loading?: boolean, onPress = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <SettingsButton
        title="Log out"
        onPress={onPress}
        variant={variant}
        loading={loading}
      />
    </ThemeProvider>,
  )

const titleColor = () => StyleSheet.flatten(screen.getByText("Log out").props.style).color

// The themed Button wraps the title in the view that carries buttonStyle, so
// walk up from the title to the nearest host view with a background colour
const buttonBackground = () => {
  let node = screen.getByText("Log out").parent
  while (node) {
    const { backgroundColor } = StyleSheet.flatten(node.props.style) ?? {}
    if (backgroundColor) return backgroundColor
    node = node.parent
  }
  return undefined
}

describe("SettingsButton", () => {
  it("calls onPress when pressed", () => {
    const onPress = jest.fn()
    renderButton("warning", false, onPress)

    fireEvent.press(screen.getByTestId("Log out"))

    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("uses the primary title colour for the warning variant", () => {
    renderButton("warning")

    expect(titleColor()).toBe(light.primary)
    expect(buttonBackground()).toBe(light.grey5)
  })

  it("uses the red title colour for the danger variant", () => {
    renderButton("danger")

    expect(titleColor()).toBe(light.red)
    expect(buttonBackground()).toBe(light.grey5)
  })

  it("uses a white title on a red button for the critical variant", () => {
    renderButton("critical")

    expect(titleColor()).toBe("white")
    expect(buttonBackground()).toBe(light.red)
  })

  it("renders a skeleton instead of the button while loading", () => {
    renderButton("danger", true)

    expect(screen.queryByText("Log out")).toBeNull()
    expect(screen.queryByTestId("Log out")).toBeNull()
  })
})
