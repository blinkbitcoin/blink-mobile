import React from "react"
import { Linking, Text } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"

import { GaloyIconButton } from "@app/components/atomic/galoy-icon-button"
import { MayChallengeModal } from "@app/components/may-challenge/modal"
import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { ThemeProvider } from "@rn-vui/themed"

jest.mock("react-native-modal", () =>
  jest.requireActual("@mocks/react-native-modal-mock"),
)

const mockShare = jest.fn()
jest.mock("@app/screens/people-screen/circles/use-circles-card", () => ({
  useCirclesCard: () => ({
    ShareImg: jest
      .requireActual("react")
      .createElement(
        jest.requireActual("react-native").Text,
        null,
        "circles share image",
      ),
    share: mockShare,
  }),
}))

// The toast host has its own spec and plays no part in this dialog.
jest.mock("@app/components/galoy-toast", () => ({ GaloyToast: () => null }))

loadLocale("en")

const renderModal = (isVisible = true, setIsVisible = jest.fn()) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <MayChallengeModal isVisible={isVisible} setIsVisible={setIsVisible} />
      </TypesafeI18n>
    </ThemeProvider>,
  )

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined)
})

describe("MayChallengeModal", () => {
  it("renders nothing while closed", () => {
    const { queryByText } = renderModal(false)

    expect(queryByText("May Challenge!")).toBeNull()
  })

  it("explains the challenge, with the circles image to share", () => {
    const { getByText } = renderModal()

    expect(getByText("May Challenge!")).toBeTruthy()
    expect(getByText(/^Want a Bitcoin Pizza Day Party\?/)).toBeTruthy()
    expect(getByText("circles share image")).toBeTruthy()
  })

  it("shares the circles from the primary button", () => {
    const { getByText } = renderModal()

    fireEvent.press(getByText("Share your circles"))

    expect(mockShare).toHaveBeenCalledTimes(1)
  })

  it("opens Blink's social links", () => {
    const { getByText } = renderModal()

    expect(getByText(/^Connect on social: /)).toBeTruthy()
    fireEvent.press(getByText("https://linktr.ee/blinkbtc"))

    expect(Linking.openURL).toHaveBeenCalledWith("https://linktr.ee/blinkbtc")
  })

  it("opens the full details page, shown without its scheme", () => {
    const { getByText } = renderModal()

    expect(getByText(/^Full details at /)).toBeTruthy()
    fireEvent.press(getByText("blink.sv/circles"))

    expect(Linking.openURL).toHaveBeenCalledWith("https://www.blink.sv/circles")
  })

  it("closes from the cross", () => {
    const setIsVisible = jest.fn()
    const view = renderModal(true, setIsVisible)

    // eslint-disable-next-line camelcase -- testing-library exposes this verbatim
    fireEvent.press(view.UNSAFE_getByType(GaloyIconButton))

    expect(setIsVisible).toHaveBeenCalledWith(false)
  })

  it("closes from a tap on the backdrop", () => {
    const setIsVisible = jest.fn()
    const { getByTestId } = renderModal(true, setIsVisible)

    fireEvent.press(getByTestId("backdrop"))

    expect(setIsVisible).toHaveBeenCalledWith(false)
  })

  it("keeps the share image inside the dialog", () => {
    const { getByTestId } = renderModal()

    const texts = getByTestId("modal").findAllByType(Text)
    expect(texts.some((node) => node.props.children === "circles share image")).toBe(true)
  })
})
