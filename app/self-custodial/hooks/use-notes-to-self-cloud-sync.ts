import { useEffect } from "react"
import { AppState } from "react-native"

import { useAccountRegistry } from "@app/hooks/use-account-registry"
import { AccountType } from "@app/types/wallet"
import { errorKind, logBreadcrumb } from "@app/utils/error-reporting"
import KeyStoreWrapper from "@app/utils/storage/secureStorage"

import { syncTransactionNotesToSelf } from "../notes-to-self-backup/sync"
import { isCloudSeedBackupCompleted, useBackupState } from "../providers/backup-state"
import { onRecoveryBundleCloudSynced } from "../recovery-bundle/refresh"
import { onTransactionNoteToSelfSaved } from "../storage/transaction-notes-to-self"

import { useSparkNetwork } from "./use-spark-network"

/** Lets a run of edits settle into one upload. */
export const NOTES_SYNC_AFTER_SAVE_MS = 10_000
/** Out of the cold-start rush (SDK connect, first balance, first render), like the bundle. */
export const NOTES_SYNC_AFTER_START_MS = 15_000

/**
 * Keeps the active self-custodial account's notes to self backed up with its cloud seed
 * backup, while it has one. A sync runs shortly after start, after an account switch and when
 * a cloud seed backup completes (a sync is owed whenever nothing was synced on this install
 * yet, so a restore from the cloud or a backup turned on long after the first note merges
 * with the cloud then); once editing pauses; when the app goes to the background; and after a
 * bundle upload proves the cloud reachable again. Silent: a failure leaves the sync owed for
 * the next one.
 */
export const useNotesToSelfCloudSync = (): void => {
  const { activeAccount } = useAccountRegistry()
  const accountId =
    activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : null
  const network = useSparkNetwork()
  const { backupState } = useBackupState()
  const isCloudBackedUp = isCloudSeedBackupCompleted(backupState)

  useEffect(() => {
    if (!accountId || !isCloudBackedUp) return undefined
    const currentAccountId = accountId
    let isCurrent = true
    let timer: ReturnType<typeof setTimeout> | null = null

    const sync = async () => {
      const mnemonic = await KeyStoreWrapper.getMnemonicForAccount(currentAccountId)
      if (!mnemonic || !isCurrent) return
      await syncTransactionNotesToSelf({ accountId: currentAccountId, network, mnemonic })
    }
    const run = () => {
      if (timer) clearTimeout(timer)
      timer = null
      sync().catch((err) => {
        logBreadcrumb(`[notes-to-self] cloud sync failed (${errorKind(err)})`)
      })
    }
    const runIn = (delayMs: number) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(run, delayMs)
    }

    runIn(NOTES_SYNC_AFTER_START_MS)
    const stopSaved = onTransactionNoteToSelfSaved((savedAccountId) => {
      if (savedAccountId === currentAccountId) runIn(NOTES_SYNC_AFTER_SAVE_MS)
    })
    const stopBundle = onRecoveryBundleCloudSynced((syncedAccountId) => {
      if (syncedAccountId === currentAccountId) run()
    })
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "background") run()
    })

    return () => {
      isCurrent = false
      if (timer) clearTimeout(timer)
      stopSaved()
      stopBundle()
      appState.remove()
    }
  }, [accountId, network, isCloudBackedUp])
}
