import React from "react"
import { Text } from "react-native"
import { render, screen } from "@testing-library/react-native"

import {
  HideAmountContextProvider,
  useHideAmount,
} from "@app/graphql/hide-amount-context"

let captured: ReturnType<typeof useHideAmount> | null = null

const Consumer: React.FC = () => {
  captured = useHideAmount()
  return <Text>{captured.hideAmount ? "hidden" : "shown"}</Text>
}

beforeEach(() => {
  captured = null
})

describe("useHideAmount", () => {
  it("defaults to showing amounts outside a provider", () => {
    render(<Consumer />)

    expect(screen.getByText("shown")).toBeTruthy()
    expect(captured?.hideAmount).toBe(false)
  })

  it("defaults to a toggle that does nothing", () => {
    render(<Consumer />)

    expect(captured?.toggleHideAmount()).toBeUndefined()
    expect(screen.getByText("shown")).toBeTruthy()
  })

  it("returns the value given by the provider", () => {
    const toggleHideAmount = jest.fn()

    render(
      <HideAmountContextProvider value={{ hideAmount: true, toggleHideAmount }}>
        <Consumer />
      </HideAmountContextProvider>,
    )

    expect(screen.getByText("hidden")).toBeTruthy()
    captured?.toggleHideAmount()
    expect(toggleHideAmount).toHaveBeenCalledTimes(1)
  })
})
