import React from "react"
import { StyleSheet } from "react-native"
import { render } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import {
  GaloyIcon,
  ICON_SIZES,
  IconNames,
  IconNamesType,
  circleDiameterThatContainsSquare,
  icons,
} from "@app/components/atomic/galoy-icon"
import theme from "@app/rne-theme/theme"

const renderWithTheme = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

// Props GaloyIcon handed to the icon component it picked (the outermost element
// carrying the icon testID).
const iconProps = (view: ReturnType<typeof render>, name: string) =>
  view.UNSAFE_root.findAll((node) => node.props.testID === `icon-${name}`)[0].props

const rootStyle = (view: ReturnType<typeof render>) => {
  const json = view.toJSON()
  if (!json || Array.isArray(json)) throw new Error("expected a single root element")
  return StyleSheet.flatten(json.props.style)
}

const marginStyle = { margin: 3 }

const lightBlack = theme.lightColors?.black

describe("circleDiameterThatContainsSquare", () => {
  it("rounds the square's diagonal", () => {
    expect(circleDiameterThatContainsSquare(24)).toBe(34)
    expect(circleDiameterThatContainsSquare(10)).toBe(14)
  })
})

describe("icon registry", () => {
  it("exposes both phosphor and custom SVG names", () => {
    expect(IconNames).toEqual(Object.keys(icons))
    expect(IconNames).toEqual(expect.arrayContaining(["info", "limits", "close"]))
  })

  it("maps size variants to pixel sizes", () => {
    expect(ICON_SIZES).toEqual({ sm: 16, md: 24, lg: 32, xl: 48 })
  })
})

describe("GaloyIcon", () => {
  it("returns null for an unmapped icon name instead of rendering undefined", () => {
    const { toJSON } = renderWithTheme(
      <GaloyIcon name={"warning-with_background" as IconNamesType} size={24} />,
    )

    expect(toJSON()).toBeNull()
  })

  describe("phosphor icons", () => {
    it("renders with a numeric size, the theme black and regular weight", () => {
      const view = renderWithTheme(<GaloyIcon name="info" size={24} />)

      expect(iconProps(view, "info")).toMatchObject({
        size: 24,
        color: lightBlack,
        weight: "regular",
        style: [undefined, { opacity: 1 }],
      })
    })

    it("passes a custom color, opacity, weight and style", () => {
      const style = { margin: 2 }
      const view = renderWithTheme(
        <GaloyIcon
          name="info"
          size={24}
          color="blue"
          opacity={0.5}
          weight="bold"
          style={style}
        />,
      )

      expect(iconProps(view, "info")).toMatchObject({
        size: 24,
        color: "blue",
        weight: "bold",
        style: [style, { opacity: 0.5 }],
      })
    })

    it("resolves a size variant", () => {
      const view = renderWithTheme(<GaloyIcon name="info" sizeVariant="lg" />)

      expect(iconProps(view, "info").size).toBe(32)
    })

    it("uses the larger of width and height", () => {
      const view = renderWithTheme(<GaloyIcon name="info" width={10} height={18} />)

      expect(iconProps(view, "info").size).toBe(18)
    })

    it("falls back to zero for a missing width or height", () => {
      const onlyWidth = { width: 12 } as unknown as { width: number; height: number }
      const onlyHeight = { height: 9 } as unknown as { width: number; height: number }

      expect(
        iconProps(renderWithTheme(<GaloyIcon name="info" {...onlyWidth} />), "info").size,
      ).toBe(12)
      expect(
        iconProps(renderWithTheme(<GaloyIcon name="info" {...onlyHeight} />), "info")
          .size,
      ).toBe(9)
    })

    it("renders inside a circular background container sized to contain the icon", () => {
      const view = renderWithTheme(
        <GaloyIcon name="info" size={24} backgroundColor="red" style={marginStyle} />,
      )

      expect(rootStyle(view)).toEqual({
        margin: 3,
        opacity: 1,
        backgroundColor: "red",
        borderRadius: 34,
        width: 34,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
      })
      expect(iconProps(view, "info")).toMatchObject({
        size: 24,
        color: lightBlack,
        weight: "regular",
      })
    })

    it("uses an explicit container size and opacity for the background container", () => {
      const view = renderWithTheme(
        <GaloyIcon
          name="info"
          size={24}
          backgroundColor="red"
          containerSize={50}
          opacity={0.4}
        />,
      )

      expect(rootStyle(view)).toMatchObject({
        opacity: 0.4,
        borderRadius: 50,
        width: 50,
        height: 50,
      })
    })
  })

  describe("custom SVG icons", () => {
    it("renders with a numeric size", () => {
      const view = renderWithTheme(<GaloyIcon name="warning-with-background" size={24} />)

      expect(iconProps(view, "warning-with-background")).toMatchObject({
        opacity: 1,
        width: 24,
        height: 24,
        color: lightBlack,
        style: undefined,
      })
    })

    it("passes color, opacity and style through", () => {
      const style = { margin: 1 }
      const view = renderWithTheme(
        <GaloyIcon name="limits" size={20} color="green" opacity={0.3} style={style} />,
      )

      expect(iconProps(view, "limits")).toMatchObject({
        opacity: 0.3,
        width: 20,
        height: 20,
        color: "green",
        style,
      })
    })

    it("keeps explicit width and height separately", () => {
      const view = renderWithTheme(
        <GaloyIcon name="warning-with-background" width={24} height={12} />,
      )

      expect(iconProps(view, "warning-with-background")).toMatchObject({
        width: 24,
        height: 12,
      })
    })

    it("renders a size variant icon without explicit dimensions", () => {
      // Without a background the SVG only receives size/width/height, so a size
      // variant alone leaves both undefined. Looks unintended; pinned as-is.
      const view = renderWithTheme(<GaloyIcon name="spinner" sizeVariant="md" />)

      expect(iconProps(view, "spinner")).toMatchObject({
        width: undefined,
        height: undefined,
      })
    })

    it("renders inside a background container using the resolved size", () => {
      const view = renderWithTheme(
        <GaloyIcon
          name="warning-with-background"
          sizeVariant="sm"
          backgroundColor="red"
        />,
      )

      expect(rootStyle(view)).toMatchObject({
        backgroundColor: "red",
        width: 23,
        height: 23,
      })
      expect(iconProps(view, "warning-with-background")).toMatchObject({
        width: 16,
        height: 16,
        color: lightBlack,
      })
    })

    it.each(["limits", "spinner", "magic-wand", "sunglasses"] as const)(
      "renders the %s icon",
      (name) => {
        const view = renderWithTheme(<GaloyIcon name={name} size={24} />)

        expect(iconProps(view, name).width).toBe(24)
      },
    )
  })
})
