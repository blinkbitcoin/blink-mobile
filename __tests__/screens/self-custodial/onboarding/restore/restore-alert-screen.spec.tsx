import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { RestoreAlertScreen } from "@app/screens/self-custodial/onboarding/restore/restore-alert-screen"

import { ContextForScreen } from "../../../helper"
import { flushEffects } from "../../../../helpers/flush-effects"

const mockNavigate = jest.fn()
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ navigate: mockNavigate }),
}))

loadLocale("en")
const LL = i18nObject("en")

const renderScreen = async () => {
  const utils = render(
    <ContextForScreen>
      <RestoreAlertScreen />
    </ContextForScreen>,
  )
  await flushEffects()
  return utils
}

describe("RestoreAlertScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("warns against restoring a phrase someone else gave you", async () => {
    const { getByText } = await renderScreen()

    expect(getByText(LL.RestoreScreen.alertTitle())).toBeTruthy()
    expect(getByText(LL.RestoreScreen.alertBody())).toBeTruthy()
  })

  it("opens the first restore step on Got it", async () => {
    const { getByText } = await renderScreen()

    fireEvent.press(getByText(LL.RestoreScreen.alertConfirm()))

    expect(mockNavigate).toHaveBeenCalledWith("selfCustodialRestorePhrase", { step: 1 })
  })
})
