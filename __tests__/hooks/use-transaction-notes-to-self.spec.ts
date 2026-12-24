import { act, renderHook, waitFor } from "@testing-library/react-native"

import { useTransactionNotesToSelf } from "@app/hooks/use-transaction-notes-to-self"
import { AccountType } from "@app/types/wallet"

let mockActiveAccount: { id: string; type: AccountType } | undefined
jest.mock("@app/hooks/use-account-registry", () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}))

/** A store for one account: what it holds in memory, what a read brings, and its listeners. */
let mockCachedAll: ReadonlyMap<string, string> | undefined
const mockLoadAll = jest.fn()
const mockListeners = new Set<() => void>()
const mockCreateStore = jest.fn()
jest.mock("@app/self-custodial/adapters/transaction-note-to-self", () => ({
  createSelfCustodialTransactionNoteToSelfStore: (accountId: string) => {
    mockCreateStore(accountId)
    return {
      loadAll: () => mockLoadAll(),
      cachedAll: () => mockCachedAll,
      subscribe: (onChange: () => void) => {
        mockListeners.add(onChange)
        return () => mockListeners.delete(onChange)
      },
    }
  },
}))

const notifyChange = () => act(() => mockListeners.forEach((listener) => listener()))

describe("useTransactionNotesToSelf", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockListeners.clear()
    mockCachedAll = undefined
    mockLoadAll.mockResolvedValue(new Map())
    mockActiveAccount = { id: "sc-1", type: AccountType.SelfCustodial }
  })

  it("has none on a custodial account and never opens a store", () => {
    mockActiveAccount = { id: "c-1", type: AccountType.Custodial }

    const { result } = renderHook(() => useTransactionNotesToSelf())

    expect(result.current.size).toBe(0)
    expect(mockCreateStore).not.toHaveBeenCalled()
  })

  it("shows the notes to self already in memory with the first frame", () => {
    mockCachedAll = new Map([["tx-1", "Rent"]])

    const { result } = renderHook(() => useTransactionNotesToSelf())

    expect(result.current.get("tx-1")).toBe("Rent")
  })

  it("reads the notes to self when none are in memory yet", async () => {
    mockLoadAll.mockResolvedValue(new Map([["tx-1", "Rent"]]))

    const { result } = renderHook(() => useTransactionNotesToSelf())

    await waitFor(() => expect(result.current.get("tx-1")).toBe("Rent"))
    expect(mockCreateStore).toHaveBeenCalledWith("sc-1")
  })

  it("keeps what it has when the store can't be read now", async () => {
    mockCachedAll = new Map([["tx-1", "Rent"]])
    mockLoadAll.mockResolvedValue(undefined)

    const { result } = renderHook(() => useTransactionNotesToSelf())

    await waitFor(() => expect(mockLoadAll).toHaveBeenCalled())
    expect(result.current.get("tx-1")).toBe("Rent")
  })

  it("follows a note to self saved after the list opened", async () => {
    const { result } = renderHook(() => useTransactionNotesToSelf())
    await waitFor(() => expect(mockLoadAll).toHaveBeenCalled())

    mockCachedAll = new Map([["tx-2", "Groceries"]])
    notifyChange()

    expect(result.current.get("tx-2")).toBe("Groceries")
  })

  it("reads again when the account's notes to self are erased", async () => {
    renderHook(() => useTransactionNotesToSelf())
    await waitFor(() => expect(mockLoadAll).toHaveBeenCalledTimes(1))

    notifyChange()

    await waitFor(() => expect(mockLoadAll).toHaveBeenCalledTimes(2))
  })

  it("stops following the store once unmounted", async () => {
    const { unmount } = renderHook(() => useTransactionNotesToSelf())
    await waitFor(() => expect(mockListeners.size).toBe(1))

    unmount()

    expect(mockListeners.size).toBe(0)
  })
})
