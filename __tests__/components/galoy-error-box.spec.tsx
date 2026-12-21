import React from "react"
import { AccessibilityInfo, StyleSheet } from "react-native"
import { act, fireEvent, render } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import { GaloyErrorBox } from "@app/components/atomic/galoy-error-box"
import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { WarningBanner } from "@app/components/warning-banner"
import theme from "@app/rne-theme/theme"

const wrap = (children: React.ReactNode) => (
  <ThemeProvider theme={theme}>{children}</ThemeProvider>
)

/** An error or warning appears without moving focus, so a screen reader must be told. */
describe("inline messages and the screen reader", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {})
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it("speaks an error as it appears", () => {
    render(wrap(<GaloyErrorBox errorMessage="Low funds" announce />))
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith("Low funds")
  })

  it("speaks a changed error once, and not again on a re-render", () => {
    const { rerender } = render(wrap(<GaloyErrorBox errorMessage="Low funds" announce />))
    act(() => jest.runAllTimers())
    rerender(wrap(<GaloyErrorBox errorMessage="Low funds" announce />))
    act(() => jest.runAllTimers())
    rerender(wrap(<GaloyErrorBox errorMessage="Amount too small" announce />))
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(2)
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      "Amount too small",
    )
  })

  it("speaks a warning banner's text", () => {
    render(wrap(<WarningBanner announce>Lightning would be cheaper</WarningBanner>))
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Lightning would be cheaper",
    )
  })

  it("stays quiet unless the screen asks it to speak", () => {
    render(wrap(<GaloyErrorBox errorMessage="Low funds" />))
    render(wrap(<WarningBanner>Lightning would be cheaper</WarningBanner>))
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
  })

  it("speaks a linked error without its tags", () => {
    render(
      wrap(
        <GaloyErrorBox
          errorMessage="Invalid phrase. <link>Contact support</link>"
          onLinkPress={jest.fn()}
          announce
        />,
      ),
    )
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Invalid phrase. Contact support",
    )
  })

  /** The last message spoken lives in the box, so a box shown again is a new appearance. */
  it("speaks the same error again when the box is shown again", () => {
    const { unmount } = render(wrap(<GaloyErrorBox errorMessage="Low funds" announce />))
    act(() => jest.runAllTimers())
    unmount()
    render(wrap(<GaloyErrorBox errorMessage="Low funds" announce />))
    act(() => jest.runAllTimers())

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(2)
  })
})

const lineOf = (element: React.ReactElement) => {
  const screen = render(wrap(element))
  const text = screen.getByText("Low funds")
  let row = text.parent
  while (row && (row.type as string) !== "View") row = row.parent
  const icon = screen.UNSAFE_queryByType(GaloyIcon)
  return {
    icon: icon?.props.name,
    iconColor: icon?.props.color,
    row: StyleSheet.flatten(row?.props.style),
    text: StyleSheet.flatten(text.props.style),
  }
}

/** Every error is a bare red line: a warning glyph centred on P3 text, with no fill, border
 *  or side padding (blink-wip#2736). */
describe("GaloyErrorBox's line", () => {
  it("draws a warning glyph and red text with no fill, border or side padding", () => {
    const { icon, iconColor, row, text } = lineOf(
      <GaloyErrorBox errorMessage="Low funds" />,
    )

    expect(icon).toBe("warning")
    expect(iconColor).toBe(theme.lightColors?.error)
    expect(text.color).toBe(theme.lightColors?.error)
    expect(row.backgroundColor).toBeUndefined()
    expect(row.borderWidth).toBeUndefined()
    expect(row.borderRadius).toBeUndefined()
    expect(row.paddingHorizontal).toBeUndefined()
  })

  it("centres the glyph on a left-aligned message", () => {
    const { row, text } = lineOf(<GaloyErrorBox errorMessage="Low funds" />)

    expect(row.alignItems).toBe("center")
    expect(row.justifyContent).toBe("flex-start")
    expect(text).toMatchObject({ textAlign: "left", flexShrink: 1 })
  })

  it("draws the glyph a screen asks for", () => {
    const { icon } = lineOf(<GaloyErrorBox errorMessage="Low funds" icon="info" />)

    expect(icon).toBe("info")
  })

  it("draws no glyph with noIcon", () => {
    const { icon } = lineOf(<GaloyErrorBox errorMessage="Low funds" noIcon />)

    expect(icon).toBeUndefined()
  })

  it("draws the same line in dark mode, in the dark error colour", () => {
    const dark = { ...theme, mode: "dark" as const }
    const screen = render(
      <ThemeProvider theme={dark}>
        <GaloyErrorBox errorMessage="Low funds" />
      </ThemeProvider>,
    )

    expect(screen.UNSAFE_getByType(GaloyIcon).props.color).toBe(theme.darkColors?.error)
    expect(StyleSheet.flatten(screen.getByText("Low funds").props.style).color).toBe(
      theme.darkColors?.error,
    )
  })
})

/** The Send error row under the amount: one line sits centred, a wrapped one reads
 *  left-aligned. */
describe("GaloyErrorBox's centred line", () => {
  /** The text hugs its width rather than filling the row, so the row centres one line with
   *  its glyph, and a wrapped message keeps a straight left edge. */
  it("centres the warning glyph and a hugging, left-aligned message", () => {
    const { icon, row, text } = lineOf(
      <GaloyErrorBox errorMessage="Low funds" centered />,
    )

    expect(icon).toBe("warning")
    expect(row.justifyContent).toBe("center")
    expect(text).toMatchObject({ textAlign: "left", flexShrink: 1 })
    expect(text.flex).toBeUndefined()
  })

  it("draws an alert in the warning colour and an error in the error colour", () => {
    const warning = lineOf(<GaloyErrorBox errorMessage="Low funds" centered isWarning />)
    const error = lineOf(<GaloyErrorBox errorMessage="Low funds" centered />)

    expect(warning.iconColor).toBe(theme.lightColors?.warning)
    expect(warning.text.color).toBe(theme.lightColors?.warning)
    expect(error.iconColor).toBe(theme.lightColors?.error)
    expect(error.text.color).toBe(theme.lightColors?.error)
  })
})

/** Send's line under the amount opens its sheet again on a tap (blink-wip#2357). */
describe("GaloyErrorBox's tappable line", () => {
  it("is a button that tells a screen reader what the tap does", () => {
    const onPress = jest.fn()
    const screen = render(
      wrap(
        <GaloyErrorBox
          errorMessage="Something went wrong"
          centered
          onPress={onPress}
          pressHint="Shows the details"
        />,
      ),
    )

    const button = screen.getByRole("button")
    expect(button.props.accessibilityHint).toBe("Shows the details")
    fireEvent.press(screen.getByText("Something went wrong"))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("is no button without an action", () => {
    const screen = render(wrap(<GaloyErrorBox errorMessage="Low funds" centered />))

    expect(screen.queryByRole("button")).toBeNull()
  })
})

/** The restore phrase error points to support through a link in its text. */
describe("GaloyErrorBox's linked line", () => {
  it("opens the link on a tap and keeps the line's colour", () => {
    const onLinkPress = jest.fn()
    const screen = render(
      wrap(
        <GaloyErrorBox
          errorMessage="Invalid phrase. <link>Contact support</link>"
          onLinkPress={onLinkPress}
        />,
      ),
    )

    const link = screen.getByText("Contact support")
    expect(StyleSheet.flatten(link.props.style)).toMatchObject({
      color: theme.lightColors?.error,
      textDecorationLine: "underline",
    })
    expect(screen.queryByText(/<link>/)).toBeNull()
    fireEvent.press(link)
    expect(onLinkPress).toHaveBeenCalledTimes(1)
  })
})
