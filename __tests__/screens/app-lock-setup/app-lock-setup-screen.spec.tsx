import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react-native"

import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { AppLockSetupScreen } from "@app/screens/app-lock-setup"
import { PinScreenPurpose } from "@app/utils/enum"

import { ContextForScreen } from "../helper"

const mockNavigate = jest.fn()
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ navigate: mockNavigate }),
}))

const mockUseHardwareBackGuard = jest.fn()
jest.mock("@app/screens/account-migration/hooks/use-hardware-back-guard", () => ({
  useHardwareBackGuard: (...args: unknown[]) => mockUseHardwareBackGuard(...args),
}))

const mockIsSensorAvailable = jest.fn()
const mockAuthenticate = jest.fn()
jest.mock("@app/utils/biometricAuthentication", () => ({
  __esModule: true,
  default: {
    isSensorAvailable: () => mockIsSensorAvailable(),
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
  },
}))

const mockSetIsBiometricsEnabled = jest.fn()
jest.mock("@app/utils/storage/secureStorage", () => ({
  __esModule: true,
  default: { setIsBiometricsEnabled: () => mockSetIsBiometricsEnabled() },
}))

const renderSetup = async () => {
  const onBiometricsEnabled = jest.fn()
  render(
    <ContextForScreen>
      <AppLockSetupScreen onBiometricsEnabled={onBiometricsEnabled} />
    </ContextForScreen>,
  )
  await act(async () => {})
  return { onBiometricsEnabled }
}

describe("AppLockSetupScreen", () => {
  loadLocale("en")
  const LL = i18nObject("en").AppLockSetup

  const press = (title: string) =>
    act(async () => {
      fireEvent.press(screen.getByText(title))
    })

  beforeEach(() => {
    jest.clearAllMocks()
    mockIsSensorAvailable.mockResolvedValue(true)
    mockSetIsBiometricsEnabled.mockResolvedValue(true)
  })

  it("swallows the hardware back, with no handler of its own", async () => {
    await renderSetup()

    expect(mockUseHardwareBackGuard).toHaveBeenCalledWith(undefined)
  })

  it("opens the PIN screen to set one", async () => {
    await renderSetup()
    await press(LL.setPin())

    expect(mockNavigate).toHaveBeenCalledWith("pin", {
      screenPurpose: PinScreenPurpose.SetPin,
    })
  })

  it("offers only the PIN where the device cannot prompt for biometrics", async () => {
    mockIsSensorAvailable.mockResolvedValue(false)
    await renderSetup()

    expect(screen.queryByText(LL.useBiometrics())).toBeNull()
    expect(screen.getByText(LL.setPin())).toBeTruthy()
  })

  it("turns biometrics on once the prompt is passed", async () => {
    mockAuthenticate.mockImplementation((_description, onSuccess) => onSuccess())
    const { onBiometricsEnabled } = await renderSetup()
    await press(LL.useBiometrics())

    expect(mockSetIsBiometricsEnabled).toHaveBeenCalledTimes(1)
    expect(onBiometricsEnabled).toHaveBeenCalledTimes(1)
  })

  it("stays when the prompt is closed", async () => {
    mockAuthenticate.mockImplementation((_description, _onSuccess, onFailure) =>
      onFailure(),
    )
    const { onBiometricsEnabled } = await renderSetup()
    await press(LL.useBiometrics())

    expect(mockSetIsBiometricsEnabled).not.toHaveBeenCalled()
    expect(onBiometricsEnabled).not.toHaveBeenCalled()
    expect(screen.getByText(LL.setPin())).toBeTruthy()
  })

  it("stays when the device could not keep the setting", async () => {
    mockAuthenticate.mockImplementation((_description, onSuccess) => onSuccess())
    mockSetIsBiometricsEnabled.mockResolvedValue(false)
    const { onBiometricsEnabled } = await renderSetup()
    await press(LL.useBiometrics())

    expect(onBiometricsEnabled).not.toHaveBeenCalled()
  })
})
