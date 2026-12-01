import React from "react"
import { Text as RNText } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"
import { ThemeProvider, useTheme } from "@rn-vui/themed"

import { RichText } from "@app/components/rich-text"

let themeColors: { black: string; grey2: string } | undefined
const ThemeProbe: React.FC = () => {
  themeColors = useTheme().theme.colors
  return null
}

const palette = () => {
  if (!themeColors) throw new Error("theme probe did not render")
  return themeColors
}

const BIG_TEXT = { fontSize: 20 }

const renderRich = (node: React.ReactElement) =>
  render(
    <ThemeProvider>
      <ThemeProbe />
      {node}
    </ThemeProvider>,
  )

describe("RichText", () => {
  it("renders plain text as a single body text in grey2", () => {
    const { getByText } = renderRich(<RichText text="Just words" />)

    expect(getByText("Just words")).toHaveStyle({
      fontSize: 13,
      lineHeight: 18,
      color: palette().grey2,
    })
  })

  it("renders <bold> segments bold and black, keeping the surrounding text", () => {
    const { getByText } = renderRich(<RichText text="Keep <bold>this</bold> safe" />)

    expect(getByText("this")).toHaveStyle({ fontWeight: "700", color: palette().black })
    expect(getByText("Keep this safe")).toBeTruthy()
  })

  it("renders <link> segments underlined", () => {
    const { getByText } = renderRich(<RichText text="Read <link>terms</link>" />)

    expect(getByText("terms")).toHaveStyle({
      textDecorationLine: "underline",
      color: palette().black,
    })
  })

  it("wires a caller-supplied tag's press handler and style", () => {
    const onPress = jest.fn()
    const { getByText } = renderRich(
      <RichText
        text="Tap <here>me</here> now"
        tags={{ here: { style: { color: "#abcdef" }, onPress } }}
      />,
    )

    fireEvent.press(getByText("me"))

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(getByText("me")).toHaveStyle({ color: "#abcdef" })
  })

  it("lets a caller override a built-in tag", () => {
    const onPress = jest.fn()
    const { getByText } = renderRich(
      <RichText text="<link>docs</link>" tags={{ link: { onPress } }} />,
    )

    fireEvent.press(getByText("docs"))

    expect(onPress).toHaveBeenCalledTimes(1)
    // The override replaces the whole handler, so the underline goes with it.
    expect(getByText("docs")).not.toHaveStyle({ textDecorationLine: "underline" })
  })

  it("still unwraps a tag nobody handles, unstyled and not pressable", () => {
    const rendered = renderRich(<RichText text="An <unknown>odd</unknown> tag" />)

    expect(rendered.getByText("An odd tag")).toBeTruthy()
    const inner = rendered
      .UNSAFE_getAllByType(RNText)
      .find((node) => node.props.children === "odd")
    expect(inner?.props.onPress).toBeUndefined()
  })

  it("leaves mismatched tags as literal text", () => {
    const { getByText } = renderRich(<RichText text="a <bold>b</link> c" />)

    expect(getByText("a <bold>b</link> c")).toBeTruthy()
  })

  it("applies the caller's style on top of the body style", () => {
    const { getByText } = renderRich(<RichText text="Big" style={BIG_TEXT} />)

    expect(getByText("Big")).toHaveStyle({ fontSize: 20, lineHeight: 18 })
  })
})
