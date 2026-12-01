import React from "react"
import { ActivityIndicator, StyleSheet } from "react-native"
import { render } from "@testing-library/react-native"

import { PaymentDestinationDisplay } from "@app/components/payment-destination-display"
import { ContextForScreen } from "../../../__tests__/screens/helper"

const renderDisplay = (props: { destination?: string; paymentType?: string }) =>
  render(
    <ContextForScreen>
      <PaymentDestinationDisplay {...props} />
    </ContextForScreen>,
  )

describe("PaymentDestinationDisplay", () => {
  it("shows a spinner while the destination is not known", () => {
    const { UNSAFE_getByType: getByType, toJSON } = renderDisplay({})

    expect(getByType(ActivityIndicator)).toBeTruthy()
    expect(JSON.stringify(toJSON())).not.toContain('"Text"')
  })

  it("shows a spinner for an empty destination", () => {
    const { UNSAFE_getByType: getByType } = renderDisplay({ destination: "" })

    expect(getByType(ActivityIndicator)).toBeTruthy()
  })

  it("appends the lightning address domain to an intraledger username", () => {
    const { getByText, UNSAFE_queryByType: queryByType } = renderDisplay({
      destination: "alice",
      paymentType: "intraledger",
    })

    const text = getByText("alice@blink.sv")
    expect(text.props.numberOfLines).toBe(1)
    expect(text.props.ellipsizeMode).toBe("middle")
    expect(queryByType(ActivityIndicator)).toBeNull()
  })

  it("shows a short destination as is for other payment types", () => {
    const { getByText, queryByText } = renderDisplay({
      destination: "alice",
      paymentType: "lightning",
    })

    expect(getByText("alice")).toBeTruthy()
    expect(queryByText(/@blink\.sv/)).toBeNull()
  })

  it("does not shorten a destination of 39 characters", () => {
    const destination = "a".repeat(39)
    const { getByText } = renderDisplay({ destination })

    expect(getByText(destination)).toBeTruthy()
  })

  it("highlights the first and last six characters of a long destination", () => {
    const destination = `lnbc12${"x".repeat(30)}end999`
    const { getByText } = renderDisplay({ destination, paymentType: "intraledger" })

    const first = getByText("lnbc12")
    const last = getByText("end999")
    expect(StyleSheet.flatten(first.props.style).fontWeight).toBe("800")
    expect(StyleSheet.flatten(last.props.style).fontWeight).toBe("800")

    // the long form never appends the domain, even for intraledger
    const whole = getByText(`lnbc12${"x".repeat(30)}end999`)
    expect(whole.props.numberOfLines).toBe(1)
    expect(whole.props.ellipsizeMode).toBe("middle")
    expect(whole.props.children).toEqual([
      expect.anything(),
      "x".repeat(30),
      expect.anything(),
    ])
  })
})
