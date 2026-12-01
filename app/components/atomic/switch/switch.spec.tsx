import React from "react"
import { StyleSheet, View, type ViewStyle } from "react-native"
import { render, fireEvent, screen } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import { Switch } from "@app/components/atomic/switch"
import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { light } from "@app/rne-theme/colors"
import theme from "@app/rne-theme/theme"

const mockWithTiming = jest.fn((value: number, _config?: { duration: number }) => value)
// Picks an end of the output range, so a style shows which colours it was given.
const mockInterpolateColor = jest.fn(
  (progress: number, _input: number[], output: string[]) =>
    progress >= 1 ? output[1] : output[0],
)

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {
    View,
  },
  // Held in a ref so the value survives re-renders, as a shared value does.
  useSharedValue: (initial: number) =>
    jest.requireActual<typeof import("react")>("react").useRef({ value: initial })
      .current,
  useAnimatedStyle: (updater: () => object) => updater(),
  withTiming: (value: number, config: { duration: number }) =>
    mockWithTiming(value, config),
  interpolateColor: (progress: number, input: number[], output: string[]) =>
    mockInterpolateColor(progress, input, output),
}))

const renderWithTheme = (component: React.ReactElement) => {
  return render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{component}</TypesafeI18n>
    </ThemeProvider>,
  )
}

const withProviders = (component: React.ReactElement) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{component}</TypesafeI18n>
  </ThemeProvider>
)

const viewStyleWithWidth = (width: number) => {
  const view = screen
    .UNSAFE_getAllByType(View)
    .find((node) => StyleSheet.flatten(node.props.style)?.width === width)
  return StyleSheet.flatten(view?.props.style) as ViewStyle
}

const trackStyle = () => viewStyleWithWidth(51)
const thumbStyle = () => viewStyleWithWidth(27)

loadLocale("en")

describe("Switch", () => {
  const mockOnValueChange = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("rendering", () => {
    it("renders without crashing", () => {
      const { toJSON } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} />,
      )

      expect(toJSON()).toBeTruthy()
    })

    it("renders with value true", () => {
      const { toJSON } = renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} />,
      )

      expect(toJSON()).toBeTruthy()
    })

    it("renders with value false", () => {
      const { toJSON } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} />,
      )

      expect(toJSON()).toBeTruthy()
    })

    it("renders in disabled state", () => {
      const { toJSON } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} disabled />,
      )

      expect(toJSON()).toBeTruthy()
    })
  })

  describe("interactions", () => {
    it("calls onValueChange with true when pressed while value is false", () => {
      const { getByTestId } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).toHaveBeenCalledWith(true)
      expect(mockOnValueChange).toHaveBeenCalledTimes(1)
    })

    it("calls onValueChange with false when pressed while value is true", () => {
      const { getByTestId } = renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).toHaveBeenCalledWith(false)
      expect(mockOnValueChange).toHaveBeenCalledTimes(1)
    })

    it("does not call onValueChange when disabled and pressed", () => {
      const { getByTestId } = renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          disabled
          testID="switch"
        />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).not.toHaveBeenCalled()
    })

    it("toggles correctly on multiple presses", () => {
      const { getByTestId, rerender } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      )

      const pressable = getByTestId("switch")

      fireEvent(pressable, "pressIn")
      expect(mockOnValueChange).toHaveBeenCalledWith(true)

      rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      )

      fireEvent(pressable, "pressIn")
      expect(mockOnValueChange).toHaveBeenCalledWith(false)

      expect(mockOnValueChange).toHaveBeenCalledTimes(2)
    })
  })

  describe("disabled state", () => {
    it("does not respond to press when disabled is true", () => {
      const { getByTestId } = renderWithTheme(
        <Switch
          value={true}
          onValueChange={mockOnValueChange}
          disabled={true}
          testID="switch"
        />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).not.toHaveBeenCalled()
    })

    it("responds to press when disabled is false", () => {
      const { getByTestId } = renderWithTheme(
        <Switch
          value={true}
          onValueChange={mockOnValueChange}
          disabled={false}
          testID="switch"
        />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).toHaveBeenCalledWith(false)
    })

    it("responds to press when disabled is not provided (default false)", () => {
      const { getByTestId } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      )

      const pressable = getByTestId("switch")
      fireEvent(pressable, "pressIn")

      expect(mockOnValueChange).toHaveBeenCalledWith(true)
    })
  })

  describe("callback behavior", () => {
    it("always inverts the current value on press", () => {
      const { getByTestId, rerender } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      )

      const pressable = getByTestId("switch")

      fireEvent(pressable, "pressIn")
      expect(mockOnValueChange).toHaveBeenLastCalledWith(true)

      rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      )
      fireEvent(pressable, "pressIn")
      expect(mockOnValueChange).toHaveBeenLastCalledWith(false)

      rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      )
      fireEvent(pressable, "pressIn")
      expect(mockOnValueChange).toHaveBeenLastCalledWith(true)
    })

    it("calls the correct callback when callback reference changes", () => {
      const firstCallback = jest.fn()
      const secondCallback = jest.fn()

      const { getByTestId, rerender } = renderWithTheme(
        <Switch value={false} onValueChange={firstCallback} testID="switch" />,
      )

      const pressable = getByTestId("switch")

      fireEvent(pressable, "pressIn")
      expect(firstCallback).toHaveBeenCalledWith(true)
      expect(secondCallback).not.toHaveBeenCalled()

      rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={false} onValueChange={secondCallback} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      )

      fireEvent(pressable, "pressIn")
      expect(secondCallback).toHaveBeenCalledWith(true)
      expect(firstCallback).toHaveBeenCalledTimes(1)
    })
  })

  describe("accessibility", () => {
    it("is announced as a switch with the default label and its state", () => {
      renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />)

      const toggle = screen.getByRole("switch")
      expect(toggle.props.accessibilityLabel).toBe("Switch")
      expect(toggle.props.accessibilityState).toEqual({ checked: true, disabled: false })
    })

    it("uses the caller's label and reports being disabled", () => {
      renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          disabled
          accessibilityLabel="Hide balance"
        />,
      )

      const toggle = screen.getByLabelText("Hide balance")
      expect(toggle.props.accessibilityState).toEqual({ checked: false, disabled: true })
    })

    it("applies the caller's style to the pressable", () => {
      const callerStyle = { marginLeft: 12 }
      renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          style={callerStyle}
          testID="switch"
        />,
      )

      expect(StyleSheet.flatten(screen.getByTestId("switch").props.style)).toMatchObject({
        marginLeft: 12,
      })
    })
  })

  describe("appearance", () => {
    it("draws an off switch with a grey track and the thumb at the start", () => {
      renderWithTheme(<Switch value={false} onValueChange={mockOnValueChange} />)

      expect(trackStyle()).toMatchObject({
        height: 31,
        borderRadius: 15.5,
        paddingHorizontal: 2,
        backgroundColor: light.grey4,
      })
      expect(trackStyle().opacity).toBeUndefined()
      expect(thumbStyle()).toMatchObject({
        height: 27,
        borderRadius: 13.5,
        backgroundColor: light._white,
        shadowColor: light._black,
        transform: [{ translateX: 0 }],
      })
      expect(mockInterpolateColor).toHaveBeenCalledWith(
        0,
        [0, 1],
        [light.grey4, light.primary],
      )
    })

    it("draws an on switch with a primary track and the thumb moved across", () => {
      renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />)

      expect(trackStyle().backgroundColor).toBe(light.primary)
      // 51 track - 27 thumb - 2 * 2 offset
      expect(thumbStyle().transform).toEqual([{ translateX: 20 }])
    })

    it("halves the track's opacity when disabled", () => {
      renderWithTheme(<Switch value={false} onValueChange={mockOnValueChange} disabled />)

      expect(trackStyle().opacity).toBe(0.5)
    })
  })

  describe("animation", () => {
    it("animates to its initial value on mount", () => {
      renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />)

      expect(mockWithTiming).toHaveBeenCalledTimes(1)
      expect(mockWithTiming).toHaveBeenCalledWith(1, { duration: 150 })
    })

    it("animates on press and skips the animation when the parent echoes the new value", () => {
      const { rerender } = renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      )
      mockWithTiming.mockClear()

      fireEvent(screen.getByTestId("switch"), "pressIn")
      expect(mockWithTiming).toHaveBeenCalledTimes(1)
      expect(mockWithTiming).toHaveBeenCalledWith(1, { duration: 150 })

      rerender(
        withProviders(
          <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />,
        ),
      )
      expect(mockWithTiming).toHaveBeenCalledTimes(1)
      expect(thumbStyle().transform).toEqual([{ translateX: 20 }])
    })

    it("animates when the value changes from outside", () => {
      const { rerender } = renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} />,
      )
      mockWithTiming.mockClear()

      rerender(withProviders(<Switch value={false} onValueChange={mockOnValueChange} />))

      expect(mockWithTiming).toHaveBeenCalledTimes(1)
      expect(mockWithTiming).toHaveBeenCalledWith(0, { duration: 150 })
    })

    it("does not animate a press while disabled", () => {
      renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          disabled
          testID="switch"
        />,
      )
      mockWithTiming.mockClear()

      fireEvent(screen.getByTestId("switch"), "pressIn")

      expect(mockWithTiming).not.toHaveBeenCalled()
    })

    it("ignores a press handler call while disabled", () => {
      renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          disabled
          testID="switch"
        />,
      )
      mockWithTiming.mockClear()

      // A disabled Pressable never fires onPressIn, so the guard is reached directly.
      const [pressable] = screen.UNSAFE_root.findAll(
        (node) => typeof node.props.onPressIn === "function",
      )
      pressable.props.onPressIn()

      expect(mockWithTiming).not.toHaveBeenCalled()
      expect(mockOnValueChange).not.toHaveBeenCalled()
    })
  })
})
