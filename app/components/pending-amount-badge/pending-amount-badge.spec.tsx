import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { AmountBadge } from "@app/components/amount-badge"
import { PendingAmountBadge } from "@app/components/pending-amount-badge"
import { ContextForScreen } from "../../../__tests__/screens/helper"

describe("PendingAmountBadge", () => {
  it("renders a visible pending badge with the chain icon", () => {
    const {
      getByText,
      getByTestId,
      UNSAFE_getByType: getByType,
    } = render(
      <ContextForScreen>
        <PendingAmountBadge amountText="+$5.00" />
      </ContextForScreen>,
    )

    expect(getByText("+$5.00")).toBeTruthy()
    expect(getByTestId("pending-receive-badge")).toBeTruthy()
    expect(getByType(AmountBadge).props).toEqual({
      amountText: "+$5.00",
      variant: "pending",
      iconName: "chain",
      visible: true,
      onPress: undefined,
      accessibilityLabel: undefined,
      testID: "pending-receive-badge",
    })
  })

  it("passes visibility, press handler and accessibility label through", () => {
    const onPress = jest.fn()
    const { getByLabelText, UNSAFE_getByType: getByType } = render(
      <ContextForScreen>
        <PendingAmountBadge
          amountText="+$5.00"
          visible
          onPress={onPress}
          accessibilityLabel="Pending deposit"
        />
      </ContextForScreen>,
    )

    fireEvent.press(getByLabelText("Pending deposit"))

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(getByType(AmountBadge).props.onPress).toBe(onPress)
  })

  it("hands visible=false to the badge so it hides", () => {
    const { UNSAFE_getByType: getByType } = render(
      <ContextForScreen>
        <PendingAmountBadge amountText="+$5.00" visible={false} />
      </ContextForScreen>,
    )

    expect(getByType(AmountBadge).props.visible).toBe(false)
  })
})
