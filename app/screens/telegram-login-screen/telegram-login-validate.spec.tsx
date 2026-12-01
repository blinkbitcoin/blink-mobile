import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native"
import { RouteProp } from "@react-navigation/native"

import { MockedProvider } from "@apollo/client/testing/react"

import { createCache } from "@app/graphql/cache"
import { TelegramLoginScreen } from "@app/screens/telegram-login-screen/telegram-login-validate"
import { PhoneValidationStackParamList } from "@app/navigation/stack-param-lists"
import {
  useTelegramLogin,
  ErrorType,
} from "@app/screens/telegram-login-screen/telegram-auth"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { i18nObject } from "@app/i18n/i18n-util"

import { ContextForScreen } from "../../../__tests__/screens/helper"

// Mock useTelegramLogin
jest.mock("@app/screens/telegram-login-screen/telegram-auth", () => {
  const actual = jest.requireActual("@app/screens/telegram-login-screen/telegram-auth")
  return {
    ...actual,
    useTelegramLogin: jest.fn(),
  }
})

const mockUseTelegramLogin = useTelegramLogin as jest.Mock

const mockRoute: RouteProp<PhoneValidationStackParamList, "telegramLoginValidate"> = {
  key: "telegram-login",
  name: "telegramLoginValidate",
  params: {
    phone: "+50378662557",
    type: "Login",
  },
}

const TelegramLogin = ({
  mockRoute,
}: {
  mockRoute: RouteProp<PhoneValidationStackParamList, "telegramLoginValidate">
}) => (
  <MockedProvider cache={createCache()}>
    <TelegramLoginScreen route={mockRoute} />
  </MockedProvider>
)

describe("Telegram Login Screen", () => {
  let LL: ReturnType<typeof i18nObject>

  beforeEach(() => {
    loadLocale("en")
    LL = i18nObject("en")

    // Default mock
    mockUseTelegramLogin.mockReturnValue({
      loading: false,
      error: null,
      isPollingForAuth: false,
      handleTelegramLogin: jest.fn(),
    })
  })

  it("renders login button", async () => {
    render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    )

    await waitFor(() => {
      expect(
        screen.getByText(LL.TelegramValidationScreen.loginWithTelegram()),
      ).toBeTruthy()
    })
  })

  it("renders screen title and description", async () => {
    render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    )

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy()
      expect(screen.getByText(LL.TelegramValidationScreen.description())).toBeTruthy()
    })
  })

  it("renders GaloyInfo while polling", async () => {
    mockUseTelegramLogin.mockReturnValueOnce({
      loading: false,
      error: null,
      isPollingForAuth: true,
      handleTelegramLogin: jest.fn(),
    })

    render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    )

    await waitFor(() => {
      expect(
        screen.getByText(LL.TelegramValidationScreen.waitingForAuthorization()),
      ).toBeTruthy()
    })
  })

  it("renders GaloyErrorBox when error exists", async () => {
    mockUseTelegramLogin.mockReturnValueOnce({
      loading: false,
      error: ErrorType.OpenAppError,
      isPollingForAuth: false,
      handleTelegramLogin: jest.fn(),
    })

    render(
      <ContextForScreen>
        <TelegramLogin mockRoute={mockRoute} />
      </ContextForScreen>,
    )

    await waitFor(() => {
      expect(
        screen.getByText(LL.TelegramValidationScreen.errorOpenAppError()),
      ).toBeTruthy()
    })
  })

  const renderWithHook = (
    hookValue: Partial<ReturnType<typeof useTelegramLogin>> | Record<string, unknown>,
    route = mockRoute,
  ) => {
    const handleTelegramLogin = jest.fn()
    mockUseTelegramLogin.mockReturnValue({
      loading: false,
      error: null,
      isPollingForAuth: false,
      handleTelegramLogin,
      ...hookValue,
    })
    render(
      <ContextForScreen>
        <TelegramLogin mockRoute={route} />
      </ContextForScreen>,
    )
    return handleTelegramLogin
  }

  it.each([
    [ErrorType.FetchParamsError, () => LL.TelegramValidationScreen.errorFetchParams()],
    [ErrorType.FetchLoginError, () => LL.TelegramValidationScreen.errorFetchLogin()],
    [ErrorType.TimeoutError, () => LL.TelegramValidationScreen.errorAuthTimeout()],
    [ErrorType.OpenAppError, () => LL.TelegramValidationScreen.errorOpenAppError()],
  ])("translates the %s error", async (error, expected) => {
    renderWithHook({ error })

    expect(await screen.findByText(expected())).toBeTruthy()
  })

  it("shows an unknown error message as it is", async () => {
    renderWithHook({ error: "Phone already used" })

    expect(await screen.findByText("Phone already used")).toBeTruthy()
  })

  it("shows no error box when the error is not a string", async () => {
    renderWithHook({ error: { code: 42 } })

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy()
    })
    for (const message of [
      LL.TelegramValidationScreen.errorFetchParams(),
      LL.TelegramValidationScreen.errorFetchLogin(),
      LL.TelegramValidationScreen.errorAuthTimeout(),
      LL.TelegramValidationScreen.errorOpenAppError(),
    ]) {
      expect(screen.queryByText(message)).toBeNull()
    }
  })

  it("shows no polling info when not polling", async () => {
    renderWithHook({})

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy()
    })
    expect(
      screen.queryByText(LL.TelegramValidationScreen.waitingForAuthorization()),
    ).toBeNull()
  })

  it("passes the phone and onboarding flag to the hook and starts the login on mount", async () => {
    const handleTelegramLogin = renderWithHook(
      {},
      { ...mockRoute, params: { ...mockRoute.params, onboarding: true } },
    )

    await waitFor(() => {
      expect(handleTelegramLogin).toHaveBeenCalled()
    })
    expect(mockUseTelegramLogin).toHaveBeenCalledWith("+50378662557", true)
  })

  it("starts the login again when the button is pressed", async () => {
    const handleTelegramLogin = renderWithHook({})
    await waitFor(() => {
      expect(handleTelegramLogin).toHaveBeenCalledTimes(1)
    })

    fireEvent.press(screen.getByText(LL.TelegramValidationScreen.loginWithTelegram()))

    expect(handleTelegramLogin).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["loading", { loading: true }],
    ["polling", { isPollingForAuth: true }],
  ])("shows the button as busy while %s", async (_label, hookValue) => {
    renderWithHook(hookValue)

    await waitFor(() => {
      expect(screen.getByText(LL.TelegramValidationScreen.text())).toBeTruthy()
    })
    expect(screen.queryByText(LL.TelegramValidationScreen.loginWithTelegram())).toBeNull()
  })
})
