import React from "react"
import { fireEvent, render, screen } from "@testing-library/react-native"

import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { ThemeProvider } from "@rn-vui/themed"

jest.mock("react-native-modal", () =>
  jest.requireActual("@mocks/react-native-modal-mock"),
)

jest.mock("@app/hooks", () => ({
  useAppConfig: () => ({ appConfig: { galoyInstance: { name: "TestBank" } } }),
}))

import { PosExplainerModal } from "@app/screens/galoy-address-screen/pos-explainer-modal"

loadLocale("en")

const renderModal = (modalVisible: boolean, toggleModal: () => void) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <PosExplainerModal modalVisible={modalVisible} toggleModal={toggleModal} />
      </TypesafeI18n>
    </ThemeProvider>,
  )

describe("PosExplainerModal", () => {
  it("renders nothing while hidden", () => {
    renderModal(false, jest.fn())

    expect(screen.queryByTestId("modal")).toBeNull()
    expect(screen.queryByText("How to use your Cash Register")).toBeNull()
  })

  it("shows the title and an explainer naming the configured bank", () => {
    renderModal(true, jest.fn())

    expect(screen.getByText("How to use your Cash Register")).toBeTruthy()
    expect(
      screen.getByText(
        "Allow people to collect payments via the Cash Register link, without accessing your wallet.\n\nThey can create invoices and payments will be sent directly to your TestBank Wallet.",
      ),
    ).toBeTruthy()
  })

  it("calls toggleModal from the close icon and the backdrop", () => {
    const toggleModal = jest.fn()
    renderModal(true, toggleModal)

    fireEvent.press(screen.getByTestId("icon-close"))
    fireEvent.press(screen.getByTestId("backdrop"))

    expect(toggleModal).toHaveBeenCalledTimes(2)
  })
})
