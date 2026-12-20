import { act, renderHook } from "@testing-library/react-native"

import { useCreateDeviceAccount } from "@app/screens/get-started-screen/use-create-device-account"

const mockReplace = jest.fn()
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ replace: mockReplace }),
}))

jest.mock("react-native-keychain", () => ({
  getInternetCredentials: async () => ({ username: "device", password: "secret" }),
}))

jest.mock("@react-native-firebase/analytics", () => () => ({ logLogin: jest.fn() }))

jest.mock("@app/utils/analytics", () => ({
  logAttemptCreateDeviceAccount: jest.fn(),
  logCreateDeviceAccountFailure: jest.fn(),
  logCreatedDeviceAccount: jest.fn(),
}))

jest.mock("@app/utils/error-logging", () => ({ reportError: jest.fn() }))

jest.mock("@app/hooks", () => ({
  useAppConfig: () => ({
    appConfig: { galoyInstance: { authUrl: "https://api.example.com" } },
  }),
  useSaveSessionProfile: () => ({ saveProfile: jest.fn() }),
}))

const mockRequestAppLockSetup = jest.fn()
jest.mock("@app/hooks/use-app-lock-setup", () => ({
  useRequestAppLockSetup: () => mockRequestAppLockSetup,
}))

const answerWith = (result?: string) => {
  global.fetch = jest.fn().mockResolvedValue({ json: async () => ({ result }) })
}

describe("useCreateDeviceAccount", () => {
  const realFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, "error").mockImplementation(() => undefined)
  })

  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
  })

  it("owes the new account an app lock before its home shows", async () => {
    answerWith("token")
    const { result } = renderHook(() => useCreateDeviceAccount())

    await act(async () => {
      await result.current.createDeviceAccountAndLogin("app-check")
    })

    expect(mockRequestAppLockSetup).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith("Primary")
    expect(mockRequestAppLockSetup.mock.invocationCallOrder[0]).toBeLessThan(
      mockReplace.mock.invocationCallOrder[0],
    )
  })

  it("owes nothing when no account was created", async () => {
    answerWith(undefined)
    const { result } = renderHook(() => useCreateDeviceAccount())

    await act(async () => {
      await result.current.createDeviceAccountAndLogin("app-check").catch(() => undefined)
    })

    expect(mockRequestAppLockSetup).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })
})
