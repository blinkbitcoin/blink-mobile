import React from "react"
import { StyleSheet } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"
import type { ReactTestInstance } from "react-test-renderer"
import { ThemeProvider } from "@rn-vui/themed"

import { InputField } from "@app/components/card-screen/input-field"
import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import theme from "@app/rne-theme/theme"

loadLocale("en")

/** The rest of InputField's spec mocks the theme away; the fill needs the real colours. */
const renderField = (props: Partial<React.ComponentProps<typeof InputField>> = {}) =>
  render(
    <TypesafeI18n locale="en">
      <ThemeProvider theme={theme}>
        <InputField label="Website" value="" onChangeText={jest.fn()} {...props} />
      </ThemeProvider>
    </TypesafeI18n>,
  )

const { surfaceInteractive, surfaceFocused } = theme.lightColors ?? {}

/** The field box: the nearest native view around the input. */
const fieldStyle = (input: ReactTestInstance) => {
  let node = input.parent
  while (node && typeof node.type !== "string") node = node.parent
  return StyleSheet.flatten(node?.props.style)
}

describe("InputField focus", () => {
  it("fills the field with surfaceFocused while it is typed in", () => {
    const onBlur = jest.fn()
    const { getByLabelText } = renderField({ onBlur })
    const input = getByLabelText("Website")
    const fill = () => fieldStyle(input).backgroundColor

    expect(fill()).toBe(surfaceInteractive)

    fireEvent(input, "focus")
    expect(fill()).toBe(surfaceFocused)

    fireEvent(input, "blur")
    expect(fill()).toBe(surfaceInteractive)
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it("draws no border on focus", () => {
    const { getByLabelText } = renderField()
    const input = getByLabelText("Website")
    const before = fieldStyle(input)

    fireEvent(input, "focus")
    const after = fieldStyle(input)

    expect(after.backgroundColor).toBe(surfaceFocused)
    expect(after.borderWidth).toBe(before.borderWidth)
    expect(after.borderColor).toBe(before.borderColor)
  })
})
