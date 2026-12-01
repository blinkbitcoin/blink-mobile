import React from "react"
import { View } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"

import { CloseCross } from "@app/components/close-cross"

jest.mock("@app/components/atomic/galoy-icon", () => ({
  GaloyIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`galoy-icon-${name}`} />
  ),
}))

describe("CloseCross", () => {
  it("renders a large close icon in the given color", () => {
    const { getByTestId } = render(<CloseCross onPress={jest.fn()} color="#123456" />)

    const icon = getByTestId("galoy-icon-close")
    expect(icon.props.size).toBe(72)
    expect(icon.props.color).toBe("#123456")
  })

  it("calls onPress when the icon is pressed", () => {
    const onPress = jest.fn()
    const { getByTestId } = render(<CloseCross onPress={onPress} color="red" />)

    fireEvent.press(getByTestId("galoy-icon-close"))

    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("pins the icon to the top right corner", () => {
    const { getByTestId } = render(<CloseCross onPress={jest.fn()} color="red" />)

    let container = getByTestId("galoy-icon-close").parent
    while (container && !container.props.style?.position) container = container.parent

    expect(container?.props.style).toEqual(
      expect.objectContaining({ position: "absolute", right: 8, top: 16 }),
    )
  })
})
