import React from "react"
import { KeyboardAvoidingView, ScrollView, StatusBar, Text } from "react-native"
import { render, screen } from "@testing-library/react-native"

import { Screen } from "@app/components/screen"

// The gesture-handler ScrollView sets state on a timer after mount, which only adds act() noise here
jest.mock("react-native-gesture-handler", () => ({
  ScrollView: jest.requireActual("react-native").ScrollView,
}))

let mockThemeMode = "light"
jest.mock("@rn-vui/themed", () => ({
  useTheme: () => ({ theme: { mode: mockThemeMode, colors: { white: "#FFFFFF" } } }),
}))

let mockIsIos = false
jest.mock("@app/utils/helper", () => ({
  get isIos() {
    return mockIsIos
  },
}))

jest.mock("react-native-safe-area-context", () => {
  const ReactActual = jest.requireActual<typeof React>("react")
  return {
    SafeAreaView: ({ children, ...props }: React.PropsWithChildren<object>) =>
      ReactActual.createElement(
        "SafeAreaView",
        { ...props, testID: "safe-area" },
        children,
      ),
  }
})

const renderScreen = (props: React.ComponentProps<typeof Screen> = {}) =>
  render(
    <Screen {...props}>
      <Text>content</Text>
    </Screen>,
  )

describe("Screen safe-area edges", () => {
  it("defaults to all edges when the header is hidden", () => {
    const { getByTestId } = renderScreen({ headerShown: false })
    expect(getByTestId("safe-area").props.edges).toEqual([
      "top",
      "left",
      "right",
      "bottom",
    ])
  })

  it("defaults to side and bottom edges when a header is shown", () => {
    const { getByTestId } = renderScreen()
    expect(getByTestId("safe-area").props.edges).toEqual(["left", "right", "bottom"])
  })

  it("lets the edges prop override the derived edges", () => {
    const { getByTestId } = renderScreen({
      headerShown: false,
      edges: ["top", "left", "right"],
    })
    expect(getByTestId("safe-area").props.edges).toEqual(["top", "left", "right"])
  })

  it("applies the edges override on scrolling screens too", () => {
    const { getByTestId } = renderScreen({ preset: "scroll", edges: ["left", "right"] })
    expect(getByTestId("safe-area").props.edges).toEqual(["left", "right"])
  })

  it("renders no SafeAreaView when unsafe, even with edges set", () => {
    const { queryByTestId } = renderScreen({ unsafe: true, edges: ["bottom"] })
    expect(queryByTestId("safe-area")).toBeNull()
  })
})

const presets = [undefined, "scroll"] as const

describe.each(presets)("Screen with preset %s", (preset) => {
  beforeEach(() => {
    mockThemeMode = "light"
    mockIsIos = false
  })

  it("renders its children", () => {
    const { getByText } = renderScreen({ preset })
    expect(getByText("content")).toBeTruthy()
  })

  it("uses dark status bar content in light mode", () => {
    renderScreen({ preset })
    expect(screen.UNSAFE_getByType(StatusBar).props.barStyle).toBe("dark-content")
  })

  it("uses light status bar content in dark mode", () => {
    mockThemeMode = "dark"
    renderScreen({ preset })
    expect(screen.UNSAFE_getByType(StatusBar).props.barStyle).toBe("light-content")
  })

  it("lets the statusBar prop override the theme-derived bar style", () => {
    mockThemeMode = "dark"
    renderScreen({ preset, statusBar: "dark-content" })
    expect(screen.UNSAFE_getByType(StatusBar).props.barStyle).toBe("dark-content")
  })

  it("defaults to the theme white background", () => {
    renderScreen({ preset })
    expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.style).toContainEqual({
      backgroundColor: "#FFFFFF",
    })
  })

  it("uses the backgroundColor prop when given", () => {
    renderScreen({ preset, backgroundColor: "#123456" })
    expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.style).toContainEqual({
      backgroundColor: "#123456",
    })
  })

  it("has no keyboard offset and no avoiding behaviour on Android by default", () => {
    renderScreen({ preset })
    const avoider = screen.UNSAFE_getByType(KeyboardAvoidingView)
    expect(avoider.props.keyboardVerticalOffset).toBe(0)
    expect(avoider.props.behavior).toBeUndefined()
  })

  it("pads for the keyboard on iOS and applies the header offset", () => {
    mockIsIos = true
    renderScreen({
      preset,
      keyboardOffset: "navigationHeader",
    })
    const avoider = screen.UNSAFE_getByType(KeyboardAvoidingView)
    expect(avoider.props.behavior).toBe("padding")
    expect(avoider.props.keyboardVerticalOffset).toBe(100)
  })
})

describe("Screen layout", () => {
  beforeEach(() => {
    mockThemeMode = "light"
    mockIsIos = false
  })

  it("applies the style prop to the safe area of a fixed screen", () => {
    const { getByTestId } = renderScreen({ style: { padding: 7 } })
    expect(getByTestId("safe-area").props.style).toContainEqual({ padding: 7 })
  })

  it("applies an empty style to a fixed screen without a style prop", () => {
    const { getByTestId } = renderScreen()
    expect(getByTestId("safe-area").props.style).toContainEqual({})
  })

  it("renders no scroll view for a fixed screen", () => {
    renderScreen({ preset: "fixed" })
    expect(screen.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0)
  })

  it("puts the content of a scrolling screen in a scroll view with the style on its content", () => {
    renderScreen({
      preset: "scroll",
      style: { padding: 7 },
      keyboardShouldPersistTaps: "handled",
    })
    const scroll = screen.UNSAFE_getByType(ScrollView)
    expect(scroll.props.contentContainerStyle).toContainEqual({ padding: 7 })
    expect(scroll.props.keyboardShouldPersistTaps).toBe("handled")
  })

  it("gives the scroll view content an empty style without a style prop", () => {
    renderScreen({ preset: "scroll" })
    expect(
      screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
    ).toContainEqual({})
  })

  it("renders no SafeAreaView on an unsafe scrolling screen", () => {
    const { queryByTestId, getByText } = renderScreen({ preset: "scroll", unsafe: true })
    expect(queryByTestId("safe-area")).toBeNull()
    expect(getByText("content")).toBeTruthy()
  })

  it("uses all edges on a scrolling screen with the header hidden", () => {
    const { getByTestId } = renderScreen({ preset: "scroll", headerShown: false })
    expect(getByTestId("safe-area").props.edges).toEqual([
      "top",
      "left",
      "right",
      "bottom",
    ])
  })

  it("uses side and bottom edges on a scrolling screen with a header", () => {
    const { getByTestId } = renderScreen({ preset: "scroll" })
    expect(getByTestId("safe-area").props.edges).toEqual(["left", "right", "bottom"])
  })
})
