import React from "react"
import { fireEvent, render, screen } from "@testing-library/react-native"

import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { ThemeProvider } from "@rn-vui/themed"

jest.mock("react-native-modal", () =>
  jest.requireActual("@mocks/react-native-modal-mock"),
)

import { AddressExplainerModal } from "@app/screens/galoy-address-screen/address-explainer-modal"

loadLocale("en")

const renderModal = (modalVisible: boolean, toggleModal?: () => void) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <AddressExplainerModal modalVisible={modalVisible} toggleModal={toggleModal} />
      </TypesafeI18n>
    </ThemeProvider>,
  )

describe("AddressExplainerModal", () => {
  it("renders nothing while hidden", () => {
    renderModal(false, jest.fn())

    expect(screen.queryByTestId("modal")).toBeNull()
    expect(screen.queryByText("How to use a Lightning address")).toBeNull()
  })

  it("shows the title, explainer and every compatible wallet when visible", () => {
    renderModal(true, jest.fn())

    expect(screen.getByText("How to use a Lightning address")).toBeTruthy()
    expect(
      screen.getByText("Share with someone that has a compatible wallet, such as:"),
    ).toBeTruthy()
    for (const wallet of [
      "Blink Wallet",
      "Blue Wallet",
      "Breez",
      "Phoenix",
      "Simple Bitcoin Wallet (SBW)",
      "Wallet of Satoshi",
    ]) {
      expect(screen.getByText(`\n• ${wallet}`)).toBeTruthy()
    }
  })

  it("calls toggleModal from the close icon and the backdrop", () => {
    const toggleModal = jest.fn()
    renderModal(true, toggleModal)

    fireEvent.press(screen.getByTestId("icon-close"))
    fireEvent.press(screen.getByTestId("backdrop"))

    expect(toggleModal).toHaveBeenCalledTimes(2)
  })

  it("renders without a toggleModal handler", () => {
    renderModal(true)

    expect(() => fireEvent.press(screen.getByTestId("icon-close"))).not.toThrow()
  })
})
