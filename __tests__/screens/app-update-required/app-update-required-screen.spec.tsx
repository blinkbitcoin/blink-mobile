import React from "react"
import { Platform } from "react-native"
import { fireEvent, render, screen } from "@testing-library/react-native"

import { AppUpdateRequiredScreen } from "@app/screens/app-update-required"
import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

import { ContextForScreen } from "../helper"
import { flushEffects } from "../../helpers/flush-effects"

loadLocale("en")
const LL = i18nObject("en")

const mockUseHardwareBackGuard = jest.fn()
jest.mock("@app/screens/account-migration/hooks/use-hardware-back-guard", () => ({
  useHardwareBackGuard: (onBack?: () => void) => mockUseHardwareBackGuard(onBack),
}))

const mockOpenStore = jest.fn()
jest.mock("@app/components/app-update/app-update-prompt-provider", () => ({
  useAppUpdate: () => ({ openStore: mockOpenStore }),
}))

const renderScreen = async () => {
  render(
    <ContextForScreen>
      <AppUpdateRequiredScreen />
    </ContextForScreen>,
  )
  await flushEffects()
}

const originalOS = Platform.OS
const setOS = (os: typeof Platform.OS) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true })

/** The mandatory update once its popup has spent its dismissals. */
describe("AppUpdateRequiredScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    loadLocale("en")
  })

  afterEach(() => setOS(originalOS))

  it("shows the hero, the three reasons and the version, with no close control", async () => {
    await renderScreen()

    expect(screen.getByTestId("icon-download")).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.requiredTitle())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.requiredLead())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.securityFixesTitle())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.securityFixesDescription())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.noOutdatedTitle())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.noOutdatedDescription())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.betterSupportTitle())).toBeTruthy()
    expect(screen.getByText(LL.AppUpdate.betterSupportDescription())).toBeTruthy()
    expect(screen.getByText("Version 1.0.0")).toBeTruthy()
    expect(screen.queryByTestId("app-update-required-close")).toBeNull()
    expect(screen.queryByText(LL.common.later())).toBeNull()
  })

  it("swallows the hardware back", async () => {
    await renderScreen()

    expect(mockUseHardwareBackGuard).toHaveBeenCalledWith(undefined)
  })

  it("opens the store on Update", async () => {
    await renderScreen()

    fireEvent.press(screen.getByText(LL.AppUpdate.update()))

    expect(mockOpenStore).toHaveBeenCalledTimes(1)
  })

  it("names the App Store on iOS", async () => {
    setOS("ios")
    await renderScreen()

    expect(screen.getByText(LL.AppUpdate.requiredStoreLineAppStore())).toBeTruthy()
  })

  /** An Android install updates from whichever store installed it. */
  it("names no store on Android", async () => {
    setOS("android")
    await renderScreen()

    expect(screen.getByText(LL.AppUpdate.requiredStoreLine())).toBeTruthy()
    expect(screen.queryByText(/App Store/)).toBeNull()
  })
})
