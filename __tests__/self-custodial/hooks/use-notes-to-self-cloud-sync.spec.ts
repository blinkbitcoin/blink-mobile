import { AppState, type AppStateStatus } from "react-native"

import { act, renderHook } from "@testing-library/react-native"

import {
  NOTES_SYNC_AFTER_SAVE_MS,
  NOTES_SYNC_AFTER_START_MS,
  useNotesToSelfCloudSync,
} from "@app/self-custodial/hooks/use-notes-to-self-cloud-sync"
import { AccountType } from "@app/types/wallet"

let mockActiveAccount: { id: string; type: AccountType } | undefined
jest.mock("@app/hooks/use-account-registry", () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}))
jest.mock("@app/self-custodial/hooks/use-spark-network", () => ({
  useSparkNetwork: () => "regtest-network",
}))

let mockIsCloudBackedUp = true
jest.mock("@app/self-custodial/providers/backup-state", () => ({
  useBackupState: () => ({ backupState: null }),
  isCloudSeedBackupCompleted: () => mockIsCloudBackedUp,
}))

const mockSync = jest.fn()
jest.mock("@app/self-custodial/notes-to-self-backup/sync", () => ({
  syncTransactionNotesToSelf: (...args: unknown[]) => mockSync(...args),
}))

let mockMnemonic: string | null = "seed words"
jest.mock("@app/utils/storage/secureStorage", () => ({
  __esModule: true,
  default: { getMnemonicForAccount: async () => mockMnemonic },
}))

let mockNoteSaved: (accountId: string) => void = () => {}
const mockStopSaved = jest.fn()
jest.mock("@app/self-custodial/storage/transaction-notes-to-self", () => ({
  onTransactionNoteToSelfSaved: (listener: (accountId: string) => void) => {
    mockNoteSaved = listener
    return mockStopSaved
  },
}))

let mockBundleSynced: (accountId: string) => void = () => {}
jest.mock("@app/self-custodial/recovery-bundle/refresh", () => ({
  onRecoveryBundleCloudSynced: (listener: (accountId: string) => void) => {
    mockBundleSynced = listener
    return jest.fn()
  },
}))

jest.mock("@app/utils/error-reporting", () => ({
  errorKind: () => "error",
  logBreadcrumb: jest.fn(),
}))

let changeApp: (state: AppStateStatus) => void = () => {}
const removeAppListener = jest.fn()

/** Lets the mnemonic read resolve and the sync start. */
const flush = () => act(async () => {})

describe("useNotesToSelfCloudSync", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockSync.mockReset().mockResolvedValue("synced")
    mockActiveAccount = { id: "account-1", type: AccountType.SelfCustodial }
    mockIsCloudBackedUp = true
    mockMnemonic = "seed words"
    mockStopSaved.mockClear()
    removeAppListener.mockClear()
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
      changeApp = handler as (state: AppStateStatus) => void
      return { remove: removeAppListener } as ReturnType<typeof AppState.addEventListener>
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  const expectSyncedOnce = () => {
    expect(mockSync).toHaveBeenCalledTimes(1)
    expect(mockSync).toHaveBeenCalledWith({
      accountId: "account-1",
      network: "regtest-network",
      mnemonic: "seed words",
    })
  }

  it("syncs shortly after start, out of the cold-start rush", async () => {
    renderHook(() => useNotesToSelfCloudSync())

    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS - 1))
    await flush()
    expect(mockSync).not.toHaveBeenCalled()

    act(() => jest.advanceTimersByTime(1))
    await flush()
    expectSyncedOnce()
  })

  it("syncs once editing pauses, one upload for a run of saves", async () => {
    renderHook(() => useNotesToSelfCloudSync())

    act(() => mockNoteSaved("account-1"))
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS - 1))
    act(() => mockNoteSaved("account-1"))
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS - 1))
    await flush()
    expect(mockSync).not.toHaveBeenCalled()

    act(() => jest.advanceTimersByTime(1))
    await flush()
    expectSyncedOnce()
  })

  it("ignores another account's saves", async () => {
    renderHook(() => useNotesToSelfCloudSync())

    act(() => mockNoteSaved("account-2"))
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS))
    await flush()

    expect(mockSync).not.toHaveBeenCalled()
  })

  it("syncs at once when the app goes to the background", async () => {
    renderHook(() => useNotesToSelfCloudSync())

    act(() => changeApp("inactive"))
    await flush()
    expect(mockSync).not.toHaveBeenCalled()

    act(() => changeApp("background"))
    await flush()
    expectSyncedOnce()
  })

  it("syncs after a bundle upload shows the cloud is reachable again", async () => {
    renderHook(() => useNotesToSelfCloudSync())

    act(() => mockBundleSynced("account-1"))
    await flush()

    expectSyncedOnce()
  })

  it("syncs when a cloud seed backup completes", async () => {
    mockIsCloudBackedUp = false
    const { rerender } = renderHook(() => useNotesToSelfCloudSync())
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS))
    await flush()
    expect(mockSync).not.toHaveBeenCalled()

    mockIsCloudBackedUp = true
    rerender({})
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS))
    await flush()

    expectSyncedOnce()
  })

  it("does nothing without a cloud seed backup", async () => {
    mockIsCloudBackedUp = false
    renderHook(() => useNotesToSelfCloudSync())

    act(() => mockNoteSaved("account-1"))
    act(() => changeApp("background"))
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS))
    await flush()

    expect(mockSync).not.toHaveBeenCalled()
  })

  it("does nothing on a custodial account", async () => {
    mockActiveAccount = { id: "account-1", type: AccountType.Custodial }
    renderHook(() => useNotesToSelfCloudSync())

    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS))
    await flush()

    expect(mockSync).not.toHaveBeenCalled()
  })

  it("does nothing without the account's seed", async () => {
    mockMnemonic = null
    renderHook(() => useNotesToSelfCloudSync())

    act(() => changeApp("background"))
    await flush()

    expect(mockSync).not.toHaveBeenCalled()
  })

  it("stops its timer and listeners when unmounted", async () => {
    const { unmount } = renderHook(() => useNotesToSelfCloudSync())

    unmount()
    act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_START_MS))
    await flush()

    expect(mockSync).not.toHaveBeenCalled()
    expect(mockStopSaved).toHaveBeenCalledTimes(1)
    expect(removeAppListener).toHaveBeenCalledTimes(1)
  })
})
