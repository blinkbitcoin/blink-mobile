import { act, renderHook } from "@testing-library/react-native"

import { useSelfCustodialHistorySyncing } from "@app/hooks/use-self-custodial-history-syncing"
import {
  emitWalletSynced,
  resetWalletSyncedForTests,
} from "@app/self-custodial/providers/wallet-synced"
import { ActiveWalletStatus } from "@app/types/wallet"

const mockWallet: { connectedAccountId: string | null; status: ActiveWalletStatus } = {
  connectedAccountId: "account-1",
  status: ActiveWalletStatus.Ready,
}
jest.mock("@app/self-custodial/providers/wallet", () => ({
  useSelfCustodialWallet: () => mockWallet,
}))

describe("useSelfCustodialHistorySyncing", () => {
  beforeEach(() => {
    resetWalletSyncedForTests()
    mockWallet.connectedAccountId = "account-1"
    mockWallet.status = ActiveWalletStatus.Ready
  })

  it("is syncing until the wallet's first sync lands", () => {
    const { result } = renderHook(() => useSelfCustodialHistorySyncing())
    expect(result.current).toBe(true)

    act(() => emitWalletSynced("account-1"))

    expect(result.current).toBe(false)
  })

  it("is done at once for a wallet that already synced this session", () => {
    emitWalletSynced("account-1")

    const { result } = renderHook(() => useSelfCustodialHistorySyncing())

    expect(result.current).toBe(false)
  })

  it("ignores another account's sync", () => {
    const { result } = renderHook(() => useSelfCustodialHistorySyncing())

    act(() => emitWalletSynced("account-2"))

    expect(result.current).toBe(true)
  })

  it("is syncing while the SDK is still connecting", () => {
    mockWallet.connectedAccountId = null
    mockWallet.status = ActiveWalletStatus.Loading

    const { result } = renderHook(() => useSelfCustodialHistorySyncing())

    expect(result.current).toBe(true)
  })

  it("stops waiting when the wallet is offline or failed, so no spinner runs forever", () => {
    mockWallet.status = ActiveWalletStatus.Offline
    const { result, rerender } = renderHook(() => useSelfCustodialHistorySyncing())
    expect(result.current).toBe(false)

    mockWallet.status = ActiveWalletStatus.Error
    rerender({})
    expect(result.current).toBe(false)
  })
})
