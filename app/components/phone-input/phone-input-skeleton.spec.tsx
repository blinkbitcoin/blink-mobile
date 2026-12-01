import React from "react"
import { View } from "react-native"
import { render } from "@testing-library/react-native"
import { createTheme, ThemeProvider, useTheme } from "@rn-vui/themed"

import PhoneInputSkeleton from "@app/components/phone-input/phone-input-skeleton"

/** The loader draws with SVG; stand-ins expose the props it was handed as plain views. */
jest.mock("react-content-loader/native", () => {
  const ReactActual = jest.requireActual<typeof React>("react")
  const { View: RNView } = jest.requireActual("react-native")
  const ContentLoader = ({
    children,
    ...props
  }: React.PropsWithChildren<Record<string, unknown>>) =>
    ReactActual.createElement(
      RNView,
      { testID: "content-loader", loader: props },
      children,
    )
  const Rect = (props: Record<string, unknown>) =>
    ReactActual.createElement(RNView, { testID: "content-loader-rect", rect: props })
  return { __esModule: true, default: ContentLoader, Rect }
})

let themeColors: { loaderBackground: string; loaderForeground: string } | undefined
const ThemeProbe: React.FC = () => {
  themeColors = useTheme().theme.colors
  return null
}

// Distinct literal colours, so swapping or dropping them cannot go unnoticed.
const theme = createTheme({
  lightColors: { loaderBackground: "#bg1", loaderForeground: "#fg1" },
})

const renderSkeleton = (node: React.ReactElement) =>
  render(
    <ThemeProvider theme={theme}>
      <View>
        <ThemeProbe />
        {node}
      </View>
    </ThemeProvider>,
  )

describe("PhoneInputSkeleton", () => {
  it("draws a 60-high full-width bar at the default speed", () => {
    const { getByTestId } = renderSkeleton(<PhoneInputSkeleton />)

    expect(getByTestId("content-loader").props.loader).toEqual(
      expect.objectContaining({ height: 60, width: "100%", speed: 0.6 }),
    )
    expect(getByTestId("content-loader-rect").props.rect).toEqual({
      x: "0",
      y: "0",
      rx: "8",
      ry: "8",
      width: "100%",
      height: 60,
    })
  })

  it("follows the height and speed it is given, for both the loader and the bar", () => {
    const { getByTestId } = renderSkeleton(<PhoneInputSkeleton height={42} speed={1.5} />)

    expect(getByTestId("content-loader").props.loader).toEqual(
      expect.objectContaining({ height: 42, speed: 1.5 }),
    )
    expect(getByTestId("content-loader-rect").props.rect.height).toBe(42)
  })

  it("paints with the theme's loader colours", () => {
    const { getByTestId } = renderSkeleton(<PhoneInputSkeleton />)
    if (!themeColors) throw new Error("theme probe did not render")

    expect(themeColors.loaderBackground).toBe("#bg1")
    expect(themeColors.loaderForeground).toBe("#fg1")
    expect(getByTestId("content-loader").props.loader).toEqual(
      expect.objectContaining({ backgroundColor: "#bg1", foregroundColor: "#fg1" }),
    )
  })
})
