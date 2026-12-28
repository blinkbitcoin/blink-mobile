import { it } from "@jest/globals"
import React from "react"
import { KeyboardAvoidingView, StatusBar, Text } from "react-native"
import { act, render } from "@testing-library/react-native"
import { NavigationContext } from "@react-navigation/native"

import { Screen } from "@app/components/screen"

const mockIsIos = { current: true }

jest.mock("@app/utils/helper", () => ({
  get isIos() {
    return mockIsIos.current
  },
}))

jest.mock("@rn-vui/themed", () => ({
  useTheme: () => ({
    theme: { mode: "light", colors: { backgroundDefault: "#FFFFFF" } },
  }),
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

describe("Screen keyboard avoidance", () => {
  const keyboardAvoidingProps = (props: React.ComponentProps<typeof Screen> = {}) =>
    renderScreen(props).UNSAFE_getByType(KeyboardAvoidingView).props

  beforeEach(() => {
    mockIsIos.current = true
  })

  it("lifts the content on iOS", () => {
    expect(keyboardAvoidingProps().behavior).toBe("padding")
  })

  it("leaves Android alone unless the screen asks", () => {
    mockIsIos.current = false
    expect(keyboardAvoidingProps().behavior).toBeUndefined()
  })

  /** Edge-to-edge no longer resizes Android's window for the keyboard. */
  it("lifts the content on Android when the screen asks", () => {
    mockIsIos.current = false
    expect(keyboardAvoidingProps({ avoidKeyboardOnAndroid: true }).behavior).toBe(
      "padding",
    )
  })

  it("takes an exact offset over the preset one", () => {
    expect(
      keyboardAvoidingProps({ keyboardOffset: "navigationHeader" })
        .keyboardVerticalOffset,
    ).toBe(100)
    expect(
      keyboardAvoidingProps({
        keyboardOffset: "navigationHeader",
        keyboardVerticalOffset: 64,
      }).keyboardVerticalOffset,
    ).toBe(64)
  })

  it("can turn the lift off, on scrolling screens too", () => {
    expect(keyboardAvoidingProps().enabled).toBe(true)
    expect(keyboardAvoidingProps({ avoidKeyboardEnabled: false }).enabled).toBe(false)
    expect(
      keyboardAvoidingProps({ preset: "scroll", avoidKeyboardEnabled: false }).enabled,
    ).toBe(false)
  })
})

type FocusEvent = "focus" | "blur"

const createNavigation = (initiallyFocused: boolean) => {
  let focused = initiallyFocused
  const listeners: Record<FocusEvent, Set<() => void>> = {
    focus: new Set(),
    blur: new Set(),
  }
  const navigation = {
    isFocused: () => focused,
    addListener: (event: FocusEvent, listener: () => void) => {
      listeners[event].add(listener)
      return () => listeners[event].delete(listener)
    },
  }
  const emit = (event: FocusEvent) => {
    focused = event === "focus"
    act(() => listeners[event].forEach((listener) => listener()))
  }
  return {
    navigation: navigation as unknown as React.ContextType<typeof NavigationContext>,
    focus: () => emit("focus"),
    blur: () => emit("blur"),
    listenerCount: () => listeners.focus.size + listeners.blur.size,
  }
}

describe("Screen status bar", () => {
  const statusBars = (view: ReturnType<typeof render>) =>
    view.UNSAFE_queryAllByType(StatusBar).map((bar) => bar.props.barStyle)

  it("renders the theme's bar style outside a navigator", () => {
    expect(statusBars(renderScreen())).toEqual(["dark-content"])
  })

  it.each(["fixed", "scroll"] as const)(
    "renders its bar only while focused (%s preset)",
    (preset) => {
      const { navigation, focus, blur } = createNavigation(true)
      const view = render(
        <NavigationContext.Provider value={navigation}>
          <Screen preset={preset} statusBar="light-content" />
        </NavigationContext.Provider>,
      )
      expect(statusBars(view)).toEqual(["light-content"])

      blur()
      expect(statusBars(view)).toEqual([])

      focus()
      expect(statusBars(view)).toEqual(["light-content"])
    },
  )

  it("renders no bar for a screen mounted in the background", () => {
    const { navigation } = createNavigation(false)
    const view = render(
      <NavigationContext.Provider value={navigation}>
        <Screen />
      </NavigationContext.Provider>,
    )
    expect(statusBars(view)).toEqual([])
  })

  it("picks up a focus that lands before it starts listening", () => {
    const { navigation } = createNavigation(false)
    let checked = false
    // Blurred on first render, focused by the time the listeners attach, with no event to hear.
    const isFocused = () => {
      const focused = checked
      checked = true
      return focused
    }
    const focusedLate = { ...navigation, isFocused } as typeof navigation
    const view = render(
      <NavigationContext.Provider value={focusedLate}>
        <Screen />
      </NavigationContext.Provider>,
    )
    expect(statusBars(view)).toEqual(["dark-content"])
  })

  it("stops listening for focus changes once unmounted", () => {
    const { navigation, listenerCount } = createNavigation(true)
    const view = render(
      <NavigationContext.Provider value={navigation}>
        <Screen />
      </NavigationContext.Provider>,
    )
    expect(listenerCount()).toBe(2)

    view.unmount()
    expect(listenerCount()).toBe(0)
  })

  /** Tabs stay mounted, and React Native applies the last mounted StatusBar entry. */
  it("gives Home its own bar style back after leaving the Earn tab", () => {
    const home = createNavigation(true)
    const earn = createNavigation(false)
    const view = render(
      <>
        <NavigationContext.Provider value={home.navigation}>
          <Screen />
        </NavigationContext.Provider>
        <NavigationContext.Provider value={earn.navigation}>
          <Screen statusBar="light-content" />
        </NavigationContext.Provider>
      </>,
    )

    home.blur()
    earn.focus()
    expect(statusBars(view)).toEqual(["light-content"])

    earn.blur()
    home.focus()
    expect(statusBars(view)).toEqual(["dark-content"])
  })
})
