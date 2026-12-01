import React from "react"
import { act, fireEvent, render } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import theme from "@app/rne-theme/theme"
import { AMOUNT_BADGE_ANIMATION, AmountBadge } from "@app/components/amount-badge"
import { PendingAmountBadge } from "@app/components/pending-amount-badge"

jest.mock("@app/components/animations", () => ({
  useDropInOutAnimation: () => ({ opacity: 1, translateY: 0 }),
}))

const renderBadge = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

describe("AmountBadge", () => {
  it("renders a leading icon only when one is asked for", () => {
    const { queryByTestId } = renderBadge(
      <AmountBadge amountText="+$78.31" variant="pending" iconName="chain" />,
    )

    expect(queryByTestId("icon-chain")).toBeTruthy()

    const { queryByTestId: queryWithoutIcon } = renderBadge(
      <AmountBadge amountText="+$78.31" variant="incoming" />,
    )

    expect(queryWithoutIcon("icon-chain")).toBeNull()
  })

  /** The whole point of #4120: the badge sits in a fixed-height slot, so an
   *  enlarged system font must truncate rather than overrun it. */
  it("caps font scaling and keeps the amount on one line", () => {
    const { getByText } = renderBadge(
      <AmountBadge amountText="+$1,234,567.89" variant="pending" iconName="chain" />,
    )

    const amount = getByText("+$1,234,567.89")
    expect(amount.props.maxFontSizeMultiplier).toBe(1.4)
    expect(amount.props.numberOfLines).toBe(1)
    expect(amount.props.ellipsizeMode).toBe("tail")
  })

  it("is not pressable without an onPress", () => {
    const { getByLabelText } = renderBadge(
      <AmountBadge amountText="+$1.00" variant="pending" />,
    )

    const badge = getByLabelText("+$1.00")
    expect(badge.props.accessibilityRole).toBe("text")
    expect(badge.props.accessibilityState?.disabled).toBe(true)
  })

  it("announces the accessibility label instead of the bare amount when given one", () => {
    const { getByLabelText, queryByLabelText } = renderBadge(
      <AmountBadge
        amountText="+$78.31"
        variant="pending"
        accessibilityLabel="+$78.31 pending"
      />,
    )

    expect(getByLabelText("+$78.31 pending")).toBeTruthy()
    expect(queryByLabelText("+$78.31")).toBeNull()
  })
})

describe("AmountBadge visibility", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("keeps the amount mounted for the exit animation, then unmounts it", () => {
    const { queryByText, rerender } = renderBadge(
      <AmountBadge amountText="+$5.00" variant="incoming" iconName="chain" />,
    )
    expect(queryByText("+$5.00")).toBeTruthy()

    rerender(
      <ThemeProvider theme={theme}>
        <AmountBadge
          amountText="+$5.00"
          variant="incoming"
          iconName="chain"
          visible={false}
        />
      </ThemeProvider>,
    )

    // Hidden from accessibility while it animates out, so look past that.
    const hidden = { includeHiddenElements: true }
    act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut - 1)
    })
    expect(queryByText("+$5.00", hidden)).toBeTruthy()

    act(() => {
      jest.advanceTimersByTime(1)
    })
    expect(queryByText("+$5.00", hidden)).toBeNull()
  })

  it("cancels the pending unmount when it becomes visible again", () => {
    const { queryByText, rerender } = renderBadge(
      <AmountBadge amountText="+$5.00" variant="incoming" visible={false} />,
    )

    rerender(
      <ThemeProvider theme={theme}>
        <AmountBadge amountText="+$5.00" variant="incoming" visible />
      </ThemeProvider>,
    )
    act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut * 2)
    })

    expect(queryByText("+$5.00")).toBeTruthy()
  })

  it("hides itself from accessibility and disables presses while hidden", () => {
    const onPress = jest.fn()
    // eslint-disable-next-line camelcase
    const { getByTestId, UNSAFE_getByProps } = renderBadge(
      <AmountBadge
        amountText="+$5.00"
        variant="pending"
        visible={false}
        onPress={onPress}
        testID="badge"
      />,
    )

    const badge = getByTestId("badge")
    expect(badge.props.accessibilityRole).toBe("button")
    expect(badge.props.accessibilityState?.disabled).toBe(true)
    fireEvent.press(badge)
    expect(onPress).not.toHaveBeenCalled()

    const animated = UNSAFE_getByProps({
      importantForAccessibility: "no-hide-descendants",
    })
    expect(animated.props.accessibilityElementsHidden).toBe(true)
  })

  it("is exposed to accessibility while visible", () => {
    // eslint-disable-next-line camelcase
    const { UNSAFE_getByProps } = renderBadge(
      <AmountBadge amountText="+$5.00" variant="pending" />,
    )

    const animated = UNSAFE_getByProps({ importantForAccessibility: "auto" })
    expect(animated.props.accessibilityElementsHidden).toBe(false)
  })

  it("colours incoming amounts green and others grey", () => {
    const { getByText } = renderBadge(
      <AmountBadge amountText="+$1.00" variant="incoming" />,
    )
    const { getByText: getOutgoing } = renderBadge(
      <AmountBadge amountText="-$1.00" variant="outgoing" />,
    )

    expect(getByText("+$1.00").props.style.color).toBe(theme.lightColors?._green)
    expect(getOutgoing("-$1.00").props.style.color).toBe(theme.lightColors?.grey2)
  })
})

describe("PendingAmountBadge", () => {
  it("renders the chain icon and carries its press action", () => {
    const onPress = jest.fn()
    const { getByTestId } = renderBadge(
      <PendingAmountBadge amountText="+$78.31" onPress={onPress} />,
    )

    const badge = getByTestId("pending-receive-badge")
    expect(getByTestId("icon-chain")).toBeTruthy()

    fireEvent.press(badge)
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
