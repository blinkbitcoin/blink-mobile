import React from "react"
import { StyleProp, StyleSheet, ViewStyle } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"
import { Input, ThemeProvider } from "@rn-vui/themed"

import { GaloyInput } from "@app/components/atomic/galoy-input"
import theme from "@app/rne-theme/theme"

/** rn-vui types `Input`'s ref as the bare TextInput underneath it, which a type query
 *  doesn't accept. Only the style prop is read here. */
const ThemedInput = Input as unknown as React.ComponentType<{
  inputContainerStyle: StyleProp<ViewStyle>
}>

describe("GaloyInput", () => {
  it("fills the field with surfaceFocused while it is typed in", () => {
    const onFocus = jest.fn()
    const onBlur = jest.fn()
    // eslint-disable-next-line camelcase -- testing-library exposes this API verbatim
    const { getByTestId, UNSAFE_getByType } = render(
      <ThemeProvider theme={theme}>
        <GaloyInput testID="url" value="" onFocus={onFocus} onBlur={onBlur} />
      </ThemeProvider>,
    )
    const fill = () =>
      StyleSheet.flatten(UNSAFE_getByType(ThemedInput).props.inputContainerStyle)
        ?.backgroundColor

    expect(fill()).toBeUndefined()

    fireEvent(getByTestId("url"), "focus")
    expect(fill()).toBe(theme.lightColors?.surfaceFocused)
    expect(onFocus).toHaveBeenCalledTimes(1)

    fireEvent(getByTestId("url"), "blur")
    expect(fill()).toBeUndefined()
    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
