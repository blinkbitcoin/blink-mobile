import React from "react"
import { ActivityIndicator, StyleSheet } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import {
  GaloyEditButton,
  GaloyIconButton,
} from "@app/components/atomic/galoy-icon-button"
import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import theme from "@app/rne-theme/theme"
import { light } from "@app/rne-theme/colors"

const renderWithTheme = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

type View = ReturnType<typeof render>

// Pressable is a memo'd component, so find it by its render-function child.
const pressableProps = (view: View) =>
  view.UNSAFE_root.findAll(
    (node) => "hitSlop" in node.props && typeof node.props.children === "function",
  )[0].props
const iconProps = (view: View) => view.UNSAFE_getByType(GaloyIcon).props

describe("GaloyIconButton", () => {
  describe("sizing", () => {
    it.each([
      ["small", 16, 23],
      ["medium", 24, 34],
      ["large", 36, 51],
    ] as const)(
      "maps the %s preset to a %ipx icon in a %ipx circle",
      (size, iconSize, container) => {
        const view = renderWithTheme(<GaloyIconButton name="info" size={size} />)

        expect(iconProps(view)).toMatchObject({
          name: "info",
          size: iconSize,
          containerSize: undefined,
        })
        expect(pressableProps(view).hitSlop).toBe(container / 2)
        expect(StyleSheet.flatten(pressableProps(view).style)).toEqual({
          width: container,
          height: container,
        })
      },
    )

    it("uses a numeric size for both the icon and its container", () => {
      const view = renderWithTheme(<GaloyIconButton name="info" size={40} />)

      expect(iconProps(view)).toMatchObject({ size: 40, containerSize: 40 })
      expect(StyleSheet.flatten(pressableProps(view).style)).toEqual({
        width: 40,
        height: 40,
      })
    })

    it("lets iconSize override the icon size while keeping the numeric container", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size={40} iconSize={18} />,
      )

      expect(iconProps(view)).toMatchObject({ size: 18, containerSize: 40 })
    })

    it("sizes the container from iconSize for a preset size", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="small" iconSize={30} />,
      )

      expect(iconProps(view).size).toBe(30)
      expect(pressableProps(view).hitSlop).toBe(21)
    })
  })

  describe("label", () => {
    it("renders the text label, drops the hit slop and is identified by the text", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" text="Details" />,
      )

      const label = view.getByText("Details")
      expect(label.props.numberOfLines).toBe(1)
      expect(StyleSheet.flatten(label.props.style)).toMatchObject({
        marginTop: 8,
        opacity: 1,
        textAlign: "center",
        fontSize: 11,
      })
      expect(pressableProps(view).hitSlop).toBe(0)
      expect(StyleSheet.flatten(pressableProps(view).style)).toEqual({
        alignItems: "center",
      })
      expect(view.getByTestId("Details")).toBeTruthy()
      expect(view.getByLabelText("Details")).toBeTruthy()
    })

    it("is identified by the icon name when there is no text", () => {
      const view = renderWithTheme(<GaloyIconButton name="info" size="medium" />)

      expect(view.getByTestId("info")).toBeTruthy()
    })

    it("dims the label when disabled", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" text="Details" disabled />,
      )

      expect(StyleSheet.flatten(view.getByText("Details").props.style).opacity).toBe(0.7)
    })
  })

  describe("icon colours", () => {
    it("shows a grey filled icon by default", () => {
      const view = renderWithTheme(<GaloyIconButton name="info" size="medium" />)

      expect(iconProps(view)).toMatchObject({
        color: light.primary,
        backgroundColor: light.grey4,
      })
      expect(iconProps(view).opacity).toBeUndefined()
    })

    it("uses custom colours when not pressed", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" color="red" backgroundColor="blue" />,
      )

      expect(iconProps(view)).toMatchObject({ color: "red", backgroundColor: "blue" })
    })

    it("dims a filled icon while pressed", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" testOnly_pressed />,
      )

      expect(iconProps(view)).toMatchObject({
        opacity: 0.7,
        color: light.primary,
        backgroundColor: light.grey4,
      })
    })

    it("keeps custom colours on a pressed filled icon", () => {
      const view = renderWithTheme(
        <GaloyIconButton
          name="info"
          size="medium"
          color="red"
          backgroundColor="blue"
          testOnly_pressed
        />,
      )

      expect(iconProps(view)).toMatchObject({
        opacity: 0.7,
        color: "red",
        backgroundColor: "blue",
      })
    })

    it("dims a disabled filled icon and disables the pressable", () => {
      const view = renderWithTheme(<GaloyIconButton name="info" size="medium" disabled />)

      expect(iconProps(view)).toMatchObject({
        opacity: 0.7,
        color: light.primary,
        backgroundColor: light.grey4,
      })
      expect(pressableProps(view).disabled).toBe(true)
    })

    it("keeps custom colours on a disabled filled icon", () => {
      const view = renderWithTheme(
        <GaloyIconButton
          name="info"
          size="medium"
          color="red"
          backgroundColor="blue"
          disabled
        />,
      )

      expect(iconProps(view)).toMatchObject({ color: "red", backgroundColor: "blue" })
    })

    it("shows an icon-only button without a background", () => {
      const view = renderWithTheme(<GaloyIconButton name="info" size="medium" iconOnly />)

      expect(iconProps(view)).toMatchObject({
        color: light.primary,
        backgroundColor: light.transparent,
      })
      expect(iconProps(view).opacity).toBeUndefined()
    })

    it("uses a custom colour on an icon-only button", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" iconOnly color="red" />,
      )

      expect(iconProps(view).color).toBe("red")
    })

    it("shows a background on a pressed icon-only button", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" iconOnly testOnly_pressed />,
      )

      expect(iconProps(view)).toMatchObject({
        opacity: 0.7,
        color: light.primary,
        backgroundColor: light.grey4,
      })
    })

    it("uses custom colours on a pressed icon-only button", () => {
      const view = renderWithTheme(
        <GaloyIconButton
          name="info"
          size="medium"
          iconOnly
          color="red"
          backgroundColor="blue"
          testOnly_pressed
        />,
      )

      expect(iconProps(view)).toMatchObject({ color: "red", backgroundColor: "blue" })
    })

    it("dims a disabled icon-only button without a background", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" iconOnly disabled />,
      )

      expect(iconProps(view)).toMatchObject({
        opacity: 0.7,
        color: light.primary,
        backgroundColor: light.transparent,
      })
    })

    it("uses a custom colour on a disabled icon-only button", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" iconOnly disabled color="red" />,
      )

      expect(iconProps(view).color).toBe("red")
    })

    it("passes the icon weight through", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" weight="bold" />,
      )

      expect(iconProps(view).weight).toBe("bold")
    })
  })

  describe("loading", () => {
    it("replaces the icon with a spinner and disables the button", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" color="red" loading />,
      )

      expect(view.UNSAFE_queryByType(GaloyIcon)).toBeNull()
      const spinner = view.UNSAFE_getByType(ActivityIndicator)
      expect(spinner.props).toMatchObject({ size: 24, color: "red" })
      expect(pressableProps(view).disabled).toBe(true)
      expect(StyleSheet.flatten(spinner.parent?.props.style)).toEqual({
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: light.grey4,
        opacity: 0.7,
        alignItems: "center",
        justifyContent: "center",
      })
    })

    it("uses the custom background behind the spinner", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" backgroundColor="blue" loading />,
      )

      const spinner = view.UNSAFE_getByType(ActivityIndicator)
      expect(StyleSheet.flatten(spinner.parent?.props.style).backgroundColor).toBe("blue")
    })

    it("keeps the spinner background transparent for icon-only buttons", () => {
      const view = renderWithTheme(
        <GaloyIconButton name="info" size="medium" iconOnly loading />,
      )

      const spinner = view.UNSAFE_getByType(ActivityIndicator)
      expect(StyleSheet.flatten(spinner.parent?.props.style).backgroundColor).toBe(
        light.transparent,
      )
      expect(spinner.props.color).toBe(light.primary)
    })
  })

  it("forwards press handlers", () => {
    const onPress = jest.fn()
    const view = renderWithTheme(
      <GaloyIconButton name="info" size="medium" onPress={onPress} />,
    )

    fireEvent.press(view.getByTestId("info"))

    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("does not fire press handlers while loading", () => {
    const onPress = jest.fn()
    const view = renderWithTheme(
      <GaloyIconButton name="info" size="medium" onPress={onPress} loading />,
    )

    fireEvent.press(view.getByTestId("info"))

    expect(onPress).not.toHaveBeenCalled()
  })
})

describe("GaloyEditButton", () => {
  type StyleFn = (state: { pressed: boolean }) => object

  it("renders a pencil icon and forwards press handlers", () => {
    const onPress = jest.fn()
    const view = renderWithTheme(<GaloyEditButton onPress={onPress} testID="edit" />)

    expect(iconProps(view)).toMatchObject({
      name: "pencil",
      size: 20,
      color: light.primary,
      opacity: 1,
    })
    expect(pressableProps(view).hitSlop).toBe(16)

    fireEvent.press(view.getByTestId("edit"))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("darkens the background and dims the icon while pressed", () => {
    const view = renderWithTheme(<GaloyEditButton testOnly_pressed />)

    expect(iconProps(view).opacity).toBe(0.7)
    const style = pressableProps(view).style as StyleFn
    expect(style({ pressed: true })).toEqual({
      width: 32,
      height: 32,
      borderRadius: 8,
      opacity: 1,
      backgroundColor: light.grey4,
      alignItems: "center",
      justifyContent: "center",
    })
    expect(style({ pressed: false })).toMatchObject({ backgroundColor: light.grey5 })
  })

  it("dims and disables the button when disabled", () => {
    const onPress = jest.fn()
    const view = renderWithTheme(
      <GaloyEditButton disabled onPress={onPress} testID="edit" />,
    )

    const style = pressableProps(view).style as StyleFn
    expect(style({ pressed: false })).toMatchObject({ opacity: 0.7 })
    expect(pressableProps(view).disabled).toBe(true)

    fireEvent.press(view.getByTestId("edit"))
    expect(onPress).not.toHaveBeenCalled()
  })
})
