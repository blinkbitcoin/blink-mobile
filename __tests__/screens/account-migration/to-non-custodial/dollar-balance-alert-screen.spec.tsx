import React from "react"
import { render, screen, fireEvent } from "@testing-library/react-native"

import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

import { MigrationDollarBalanceAlertScreen } from "@app/screens/account-migration/to-non-custodial/dollar-balance-alert-screen"
import { ContextForScreen } from "../../helper"
import { flushEffects } from "../../../helpers/flush-effects"

loadLocale("en")
const LL = i18nObject("en")

const mockNavigate = jest.fn()

jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ navigate: mockNavigate }),
}))

const renderScreen = () =>
  render(
    <ContextForScreen>
      <MigrationDollarBalanceAlertScreen />
    </ContextForScreen>,
  )

describe("MigrationDollarBalanceAlertScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    loadLocale("en")
  })

  it("renders the warning hero, title, body and Got it", async () => {
    renderScreen()
    await flushEffects()

    const alertLL = LL.AccountMigration.dollarBalanceAlert
    expect(screen.getByTestId("icon-warning")).toBeTruthy()
    expect(screen.getByText(alertLL.title())).toBeTruthy()
    expect(screen.getByText(alertLL.body())).toBeTruthy()
    expect(screen.getByText(alertLL.cta())).toBeTruthy()
  })

  it("reads the row to a screen reader as the sentence, not its test id", async () => {
    renderScreen()
    await flushEffects()

    expect(
      screen.getByTestId("migration-dollar-balance-alert-row").props.accessibilityLabel,
    ).toBe(LL.AccountMigration.dollarBalanceAlert.body())
  })

  it("continues to keep-receiving on Got it", async () => {
    renderScreen()
    await flushEffects()

    fireEvent.press(screen.getByTestId("migration-dollar-balance-alert-cta"))

    expect(mockNavigate).toHaveBeenCalledWith("accountMigrationKeepReceiving")
  })
})
