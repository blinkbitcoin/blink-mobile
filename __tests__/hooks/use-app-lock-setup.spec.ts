import { act, renderHook } from "@testing-library/react-native"

import {
  AppLockSetupStatus,
  useAppLockSetup,
  useRequestAppLockSetup,
} from "@app/hooks/use-app-lock-setup"
import type { PersistentState } from "@app/store/persistent-state/state-migrations"

let mockIsEnabled = true
jest.mock("@app/config/feature-flags-context", () => ({
  useRemoteConfig: () => ({ appLockAtAccountOpeningEnabled: mockIsEnabled }),
}))

let mockState: Partial<PersistentState> = {}
const mockUpdateState = jest.fn(
  (update: (prev: PersistentState | undefined) => PersistentState | undefined) => {
    mockState = update(mockState as PersistentState) ?? mockState
  },
)
jest.mock("@app/store/persistent-state", () => ({
  usePersistentStateContext: () => ({
    persistentState: mockState,
    updateState: mockUpdateState,
  }),
}))

/** Focus is the screen's own, so the hook only needs its callback run when it changes. */
jest.mock("@react-navigation/native", () => {
  const { useEffect } = jest.requireActual("react")
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) }
})

const mockReadPin = jest.fn()
const mockReadBiometrics = jest.fn()
jest.mock("@app/utils/storage/secureStorage", () => ({
  __esModule: true,
  default: {
    readIsPinEnabled: () => mockReadPin(),
    readIsBiometricsEnabled: () => mockReadBiometrics(),
  },
}))

const NO = { status: "no" }
const YES = { status: "yes" }
const FAILED = { status: "failed", err: new Error("locked") }

const renderSettled = async () => {
  const view = renderHook(() => useAppLockSetup())
  await act(async () => {})
  return view
}

describe("useAppLockSetup", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsEnabled = true
    mockState = { isAppLockSetupPending: true }
    mockReadPin.mockResolvedValue(NO)
    mockReadBiometrics.mockResolvedValue(NO)
  })

  it("requires a lock for a newly opened account on a device without one", async () => {
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.Required)
    expect(mockState.isAppLockSetupPending).toBe(true)
  })

  it("holds the home until the device's lock has been read", async () => {
    mockReadPin.mockReturnValue(new Promise(() => {}))
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.Checking)
  })

  it("asks nothing of an account that was not opened here", async () => {
    mockState = {}
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.NotNeeded)
    expect(mockReadPin).not.toHaveBeenCalled()
  })

  it("asks nothing while the requirement is off, and keeps the mark", async () => {
    mockIsEnabled = false
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.NotNeeded)
    expect(mockState.isAppLockSetupPending).toBe(true)
  })

  it("is satisfied by a PIN", async () => {
    mockReadPin.mockResolvedValue(YES)
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.NotNeeded)
    expect(mockState.isAppLockSetupPending).toBeUndefined()
  })

  it("is satisfied by biometrics turned on from the setup itself", async () => {
    const { result, rerender } = await renderSettled()
    mockReadBiometrics.mockResolvedValue(YES)

    await act(async () => {
      await result.current.refresh()
    })
    rerender({})

    expect(result.current.status).toBe(AppLockSetupStatus.NotNeeded)
    expect(mockState.isAppLockSetupPending).toBeUndefined()
  })

  it("never asks over a lock it could not read, and asks again later", async () => {
    mockReadPin.mockResolvedValue(FAILED)
    const { result } = await renderSettled()

    expect(result.current.status).toBe(AppLockSetupStatus.NotNeeded)
    expect(mockState.isAppLockSetupPending).toBe(true)
  })
})

describe("useRequestAppLockSetup", () => {
  it("marks the lock as owed", () => {
    mockState = {}
    const { result } = renderHook(() => useRequestAppLockSetup())

    act(() => result.current())

    expect(mockState.isAppLockSetupPending).toBe(true)
  })
})
