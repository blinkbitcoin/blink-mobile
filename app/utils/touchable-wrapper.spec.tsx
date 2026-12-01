import React from "react"
import { Text } from "react-native"
import { fireEvent, render, screen } from "@testing-library/react-native"

import { TouchableHighlight } from "@app/utils/touchable-wrapper"

describe("TouchableHighlight", () => {
  it("renders its children", () => {
    render(
      <TouchableHighlight>
        <Text>Tap me</Text>
      </TouchableHighlight>,
    )

    expect(screen.getByText("Tap me")).toBeTruthy()
  })

  it("forwards onPress to the React Native TouchableHighlight", () => {
    const onPress = jest.fn()
    render(
      <TouchableHighlight onPress={onPress} testID="wrapper">
        <Text>Tap me</Text>
      </TouchableHighlight>,
    )

    fireEvent.press(screen.getByText("Tap me"))

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId("wrapper")).toBeTruthy()
  })

  it("does not fire onPress when disabled", () => {
    const onPress = jest.fn()
    render(
      <TouchableHighlight onPress={onPress} disabled>
        <Text>Tap me</Text>
      </TouchableHighlight>,
    )

    fireEvent.press(screen.getByText("Tap me"))

    expect(onPress).not.toHaveBeenCalled()
  })

  it("passes accessibility props through", () => {
    render(
      <TouchableHighlight accessibilityLabel="Primary action">
        <Text>Tap me</Text>
      </TouchableHighlight>,
    )

    expect(screen.getByLabelText("Primary action")).toBeTruthy()
  })
})
