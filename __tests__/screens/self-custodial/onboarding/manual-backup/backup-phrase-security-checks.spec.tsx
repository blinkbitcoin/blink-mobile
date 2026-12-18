import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { BackupPhraseSecurityChecks } from "@app/screens/self-custodial/onboarding/manual-backup/backup-phrase-security-checks"

import { ContextForScreen } from "../../../helper"
import { flushEffects } from "../../../../helpers/flush-effects"

jest.mock("@app/components/icon-hero", () => {
  const { Text, View } = jest.requireActual("react-native")
  return {
    IconHero: ({
      title,
      subtitle,
      icon,
    }: {
      title: string
      subtitle?: React.ReactNode
      icon: string
    }) => (
      <View testID={`icon-hero-${icon}`}>
        <Text>{title}</Text>
        {subtitle}
      </View>
    ),
  }
})

loadLocale("en")
const LL = i18nObject("en")

describe("BackupPhraseSecurityChecks", () => {
  it("leads with the warning hero and says the phrase is on the next screen", async () => {
    const { getByTestId, getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(getByTestId("icon-hero-warning")).toBeTruthy()
    expect(
      getByText(LL.BackupScreen.ManualBackup.Alerts.nextScreenSubtitle()),
    ).toBeTruthy()
  })

  it("renders the title and only the first checkbox on mount", async () => {
    const { getByText, queryByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.loseMoneyTitle())).toBeTruthy()
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck())).toBeTruthy()
    expect(queryByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck())).toBeNull()
    expect(queryByText(LL.BackupScreen.ManualBackup.Alerts.showingCheck())).toBeNull()
  })

  it("reveals the second checkbox after checking the first", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck())).toBeTruthy()
  })

  it("reveals the third checkbox after checking the second", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck()))
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.showingCheck())).toBeTruthy()
  })

  it("does not call onContinue while any checkbox is unchecked", async () => {
    const onContinue = jest.fn()
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.common.continue()))
    expect(onContinue).not.toHaveBeenCalled()
  })

  it("calls onContinue exactly once when all three checkboxes are checked", async () => {
    const onContinue = jest.fn()
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.showingCheck()))

    fireEvent.press(getByText(LL.common.continue()))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it("keeps already-revealed checkboxes visible after toggling an earlier one off", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))

    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck())).toBeTruthy()
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.showingCheck())).toBeTruthy()
  })

  it("re-enables the Continue button after re-checking the toggled-off box, and onContinue fires (Bug guard)", async () => {
    const onContinue = jest.fn()
    const { getByText } = render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.sharingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.showingCheck()))
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.common.continue()))
    expect(onContinue).not.toHaveBeenCalled()

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.losingCheck()))
    fireEvent.press(getByText(LL.common.continue()))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })
})
