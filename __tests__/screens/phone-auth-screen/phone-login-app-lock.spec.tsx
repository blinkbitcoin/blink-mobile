import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type { RouteProp } from "@react-navigation/native"

import { PhoneCodeChannelType } from "@app/graphql/generated"
import type { PhoneValidationStackParamList } from "@app/navigation/stack-param-lists"
import { PhoneLoginInitiateType } from "@app/screens/phone-auth-screen/phone-login-initiate-type"
import { PhoneLoginValidationScreen } from "@app/screens/phone-auth-screen/phone-login-validation"

import { flushEffects } from "../../helpers/flush-effects"
import { ContextForScreen } from "../helper"

/** The friendly channel names alone: the module behind them loads app-check. */
jest.mock("@app/screens/phone-auth-screen/request-phone-code-login", () => ({
  PhoneCodeChannelToFriendlyName: { SMS: "SMS" },
}))

jest.mock("@react-native-firebase/analytics", () => () => ({
  logLogin: jest.fn(),
  logEvent: jest.fn(),
}))

const mockUserLogin = jest.fn()
jest.mock("@app/graphql/generated", () => ({
  ...jest.requireActual("@app/graphql/generated"),
  useUserLoginMutation: () => [mockUserLogin],
}))

/** Signed out, so the code logs in rather than upgrading a trial account. */
jest.mock("@app/graphql/level-context", () => ({
  ...jest.requireActual("@app/graphql/level-context"),
  useLevel: () => ({ currentLevel: "NonAuth" }),
}))

jest.mock("@app/hooks", () => ({
  ...jest.requireActual("@app/hooks"),
  useSaveSessionProfile: () => ({ saveProfile: jest.fn() }),
}))

const mockReplace = jest.fn()
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ replace: mockReplace, navigate: jest.fn() }),
}))

const mockRequestAppLockSetup = jest.fn()
jest.mock("@app/hooks/use-app-lock-setup", () => ({
  useRequestAppLockSetup: () => mockRequestAppLockSetup,
}))

const enterCode = async (type: PhoneLoginInitiateType) => {
  const route: RouteProp<PhoneValidationStackParamList, "phoneLoginValidate"> = {
    key: "phoneLoginValidate",
    name: "phoneLoginValidate",
    params: { phone: "+50760000000", channel: PhoneCodeChannelType.Sms, type },
  }
  render(
    <ContextForScreen>
      <PhoneLoginValidationScreen route={route} />
    </ContextForScreen>,
  )
  await flushEffects()
  await act(async () => {
    fireEvent.changeText(screen.getByPlaceholderText("000000"), "123456")
  })
}

describe("the app lock a phone login owes", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUserLogin.mockResolvedValue({
      data: { userLogin: { authToken: "token", totpRequired: false, errors: [] } },
    })
  })

  it("is asked for when the user came to open an account", async () => {
    await enterCode(PhoneLoginInitiateType.CreateAccount)

    expect(mockReplace).toHaveBeenCalledWith("Primary")
    expect(mockRequestAppLockSetup).toHaveBeenCalledTimes(1)
  })

  it("is not asked for when the user logs in to the account they have", async () => {
    await enterCode(PhoneLoginInitiateType.Login)

    expect(mockReplace).toHaveBeenCalledWith("Primary")
    expect(mockRequestAppLockSetup).not.toHaveBeenCalled()
  })
})
