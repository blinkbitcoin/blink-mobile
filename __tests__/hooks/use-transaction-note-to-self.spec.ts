import { AppState, type AppStateStatus, Keyboard } from "react-native"

import { it } from "@jest/globals"
import { act, renderHook, waitFor } from "@testing-library/react-native"

import { useTransactionNoteToSelf } from "@app/hooks/use-transaction-note-to-self"
import { AccountType } from "@app/types/wallet"

let mockActiveAccount: { id: string; type: AccountType } | undefined
jest.mock("@app/hooks/use-account-registry", () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}))

const mockLoad = jest.fn()
const mockSave = jest.fn()
const mockCached = jest.fn()
jest.mock("@app/self-custodial/adapters/transaction-note-to-self", () => ({
  createSelfCustodialTransactionNoteToSelfStore: () => ({
    load: (...args: unknown[]) => mockLoad(...args),
    save: (...args: unknown[]) => mockSave(...args),
    cached: (...args: unknown[]) => mockCached(...args),
  }),
}))

/** Accounts whose notice has been seen on this install. */
let mockNoticeSeenBy = new Set<string>()
const mockMarkNoticeSeen = jest.fn()
jest.mock("@app/self-custodial/storage/transaction-note-to-self-notice", () => ({
  hasSeenTransactionNoteToSelfNotice: async (accountId: string) =>
    mockNoticeSeenBy.has(accountId),
  markTransactionNoteToSelfNoticeSeen: (...args: unknown[]) =>
    mockMarkNoticeSeen(...args),
}))

let changeApp: (state: AppStateStatus) => void = () => {}
const removeListener = jest.fn()

describe("useTransactionNoteToSelf", () => {
  beforeEach(() => {
    removeListener.mockClear()
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
      changeApp = handler as (state: AppStateStatus) => void
      return { remove: removeListener } as ReturnType<typeof AppState.addEventListener>
    })
    mockNoticeSeenBy = new Set()
    mockMarkNoticeSeen.mockReset().mockImplementation(async (accountId: string) => {
      mockNoticeSeenBy.add(accountId)
      return true
    })
    mockActiveAccount = { id: "account-1", type: AccountType.SelfCustodial }
    mockLoad.mockReset().mockResolvedValue("")
    mockSave.mockReset().mockResolvedValue(true)
    mockCached.mockReset().mockReturnValue(undefined)
  })

  it("shows a note to self already in memory on the first frame, without reading", async () => {
    mockCached.mockReturnValue("Rent")
    const frames: string[] = []
    const { result } = renderHook(() => {
      const state = useTransactionNoteToSelf("tx-1")
      frames.push(state.noteToSelf)
      return state
    })

    expect(frames[0]).toBe("Rent")
    await act(async () => {})
    expect(mockLoad).not.toHaveBeenCalled()

    act(() => result.current.setNoteToSelf("Rent March"))
    act(() => result.current.save())
    expect(mockSave).toHaveBeenCalledWith("tx-1", "Rent March")
  })

  it("shows the note to self stored for the payment", async () => {
    mockLoad.mockResolvedValue("Rent")
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))

    await waitFor(() => expect(result.current.noteToSelf).toBe("Rent"))
    expect(mockLoad).toHaveBeenCalledWith("tx-1")
  })

  it("saves the cleaned note to self, and shows it cleaned", async () => {
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
    await waitFor(() => expect(mockLoad).toHaveBeenCalled())
    await act(async () => {})

    act(() => result.current.setNoteToSelf("  Rent\nMarch "))
    act(() => result.current.save())

    expect(mockSave).toHaveBeenCalledWith("tx-1", "Rent March")
    expect(result.current.noteToSelf).toBe("Rent March")
  })

  it("skips a save when nothing changed", async () => {
    mockLoad.mockResolvedValue("Rent")
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
    await waitFor(() => expect(result.current.noteToSelf).toBe("Rent"))

    act(() => result.current.save())

    expect(mockSave).not.toHaveBeenCalled()
  })

  it("saves nothing while the store can't be read", async () => {
    mockLoad.mockResolvedValue(undefined)
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
    await act(async () => {})

    act(() => result.current.setNoteToSelf("Rent"))
    act(() => result.current.save())

    expect(mockSave).not.toHaveBeenCalled()
  })

  it("keeps what was typed when the screen closes without a blur", async () => {
    const { result, unmount } = renderHook(() => useTransactionNoteToSelf("tx-1"))
    await act(async () => {})

    act(() => result.current.setNoteToSelf("Rent"))
    unmount()

    expect(mockSave).toHaveBeenCalledWith("tx-1", "Rent")
  })

  it("keeps what was typed while the store was loading, over the stored one", async () => {
    let finishLoad: (noteToSelf: string) => void = () => {}
    mockLoad.mockReturnValue(
      new Promise<string>((resolve) => {
        finishLoad = resolve
      }),
    )
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))

    act(() => result.current.setNoteToSelf("Coffee"))
    await act(async () => finishLoad("Rent"))

    expect(result.current.noteToSelf).toBe("Coffee")
    act(() => result.current.save())
    expect(mockSave).toHaveBeenCalledWith("tx-1", "Coffee")
  })

  it("tries a save again after one that wasn't stored", async () => {
    mockSave.mockResolvedValueOnce(false)
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
    await act(async () => {})

    act(() => result.current.setNoteToSelf("Rent"))
    await act(async () => result.current.save())
    act(() => result.current.save())

    expect(mockSave).toHaveBeenCalledTimes(2)
    expect(mockSave).toHaveBeenLastCalledWith("tx-1", "Rent")
  })

  describe("leaving the app", () => {
    it.each<AppStateStatus>(["background", "inactive"])(
      "keeps what was typed when the app goes %s, leaving the field as typed",
      async (state) => {
        const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
        await act(async () => {})

        act(() => result.current.setNoteToSelf("Rent "))
        act(() => changeApp(state))

        expect(mockSave).toHaveBeenCalledWith("tx-1", "Rent")
        expect(result.current.noteToSelf).toBe("Rent ")
      },
    )

    it("saves nothing when the app comes back", async () => {
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})

      act(() => result.current.setNoteToSelf("Rent"))
      act(() => changeApp("active"))

      expect(mockSave).not.toHaveBeenCalled()
    })

    it("stops listening when the screen closes", async () => {
      const { unmount } = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})

      unmount()

      expect(removeListener).toHaveBeenCalledTimes(1)
    })
  })

  it("keeps a custodial note to self only on screen", async () => {
    mockActiveAccount = { id: "account-1", type: AccountType.Custodial }
    const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))

    act(() => result.current.setNoteToSelf("Rent"))
    act(() => result.current.save())

    expect(result.current.noteToSelf).toBe("Rent")
    expect(mockLoad).not.toHaveBeenCalled()
    expect(mockSave).not.toHaveBeenCalled()
  })

  describe("the on-this-phone notice", () => {
    const dismissKeyboard = jest.spyOn(Keyboard, "dismiss")
    beforeEach(() => dismissKeyboard.mockClear())

    it("opens on the first focus and marks itself seen", async () => {
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})

      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(true)
      expect(mockMarkNoticeSeen).toHaveBeenCalledTimes(1)
      expect(mockMarkNoticeSeen).toHaveBeenCalledWith("account-1")
      expect(dismissKeyboard).toHaveBeenCalledTimes(1)

      act(() => result.current.dismissNotice())
      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(false)
      expect(mockMarkNoticeSeen).toHaveBeenCalledTimes(1)
    })

    it("never opens again once seen on this account", async () => {
      mockNoticeSeenBy.add("account-1")
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})

      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(false)
      expect(mockMarkNoticeSeen).not.toHaveBeenCalled()
    })

    it("opens once more on another account, which backs up on its own", async () => {
      const first = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})
      act(() => first.result.current.onFocus())
      first.unmount()

      mockActiveAccount = { id: "account-2", type: AccountType.SelfCustodial }
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-2"))
      await act(async () => {})
      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(true)
      expect(mockMarkNoticeSeen).toHaveBeenLastCalledWith("account-2")
    })

    it("waits for the flag before deciding", () => {
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))

      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(false)
    })

    it("never opens on a custodial account", async () => {
      mockActiveAccount = { id: "account-1", type: AccountType.Custodial }
      const { result } = renderHook(() => useTransactionNoteToSelf("tx-1"))
      await act(async () => {})

      act(() => result.current.onFocus())

      expect(result.current.isNoticeVisible).toBe(false)
    })
  })
})
