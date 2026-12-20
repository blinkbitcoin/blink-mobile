import React from "react"
import { fireEvent, render } from "@testing-library/react-native"
import type { RouteProp } from "@react-navigation/native"

import { loadLocale } from "@app/i18n/i18n-util.sync"
import type { RootStackParamList } from "@app/navigation/stack-param-lists"
import { LoginMethodScreen } from "@app/screens/authentication-screen/login-method-screen"
import { PhoneLoginInitiateType } from "@app/screens/phone-auth-screen/phone-login-initiate-type"

import { flushEffects } from "../../helpers/flush-effects"
import { ContextForScreen } from "../helper"

loadLocale("en")

const mockNavigate = jest.fn()
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ navigate: mockNavigate }),
}))

jest.mock("@app/screens/phone-auth-screen", () => ({
  ...jest.requireActual("@app/screens/phone-auth-screen/phone-login-initiate-type"),
  useRequestPhoneCodeLogin: () => ({
    isSmsSupported: true,
    isWhatsAppSupported: true,
    loadingSupportedCountries: false,
  }),
}))

const renderScreen = async (type: PhoneLoginInitiateType) => {
  const route = {
    key: "login",
    name: "login",
    params: { type },
  } as RouteProp<RootStackParamList, "login">
  const screen = render(
    <ContextForScreen>
      <LoginMethodScreen route={route} />
    </ContextForScreen>,
  )
  await flushEffects()
  return screen
}

describe("LoginMethodScreen", () => {
  beforeEach(() => jest.clearAllMocks())

  it("offers SMS, WhatsApp and email to log in, and nothing else", async () => {
    const { getByText, queryByText } = await renderScreen(PhoneLoginInitiateType.Login)

    expect(getByText("SMS")).toBeTruthy()
    expect(getByText("WhatsApp")).toBeTruthy()
    expect(getByText("Email")).toBeTruthy()
    expect(queryByText("Telegram")).toBeNull()
  })

  it("starts on SMS and opens the phone flow with it", async () => {
    const { getByText } = await renderScreen(PhoneLoginInitiateType.CreateAccount)

    fireEvent.press(getByText("Use SMS"))

    expect(mockNavigate).toHaveBeenCalledWith("phoneFlow", {
      screen: "phoneLoginInitiate",
      params: expect.objectContaining({ channel: "SMS", title: "Use SMS" }),
    })
  })
})
