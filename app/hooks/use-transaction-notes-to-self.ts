import { useEffect, useMemo, useState } from "react"

import { createSelfCustodialTransactionNoteToSelfStore } from "@app/self-custodial/adapters/transaction-note-to-self"
import { type TransactionNoteToSelfStore } from "@app/types/transaction-note-to-self"
import { AccountType } from "@app/types/wallet"

import { useAccountRegistry } from "./use-account-registry"

const NO_NOTES_TO_SELF: ReadonlyMap<string, string> = new Map()

/**
 * Every note to self on the active account, by payment id, for a list of payments. Self-custodial
 * accounts keep them on this device; a custodial account has none until the backend saves them.
 * Follows the store, so a note to self saved on the details screen shows when the list is back.
 */
export const useTransactionNotesToSelf = (): ReadonlyMap<string, string> => {
  const { activeAccount } = useAccountRegistry()
  const accountId = activeAccount?.id
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial

  const store = useMemo<TransactionNoteToSelfStore | undefined>(
    () =>
      isSelfCustodial && accountId
        ? createSelfCustodialTransactionNoteToSelfStore(accountId)
        : undefined,
    [isSelfCustodial, accountId],
  )

  /** Read once, for the first frame: notes to self already in memory show with the list. */
  const [notesToSelf, setNotesToSelf] = useState<ReadonlyMap<string, string>>(
    () => store?.cachedAll() ?? NO_NOTES_TO_SELF,
  )

  useEffect(() => {
    if (!store) {
      setNotesToSelf(NO_NOTES_TO_SELF)
      return
    }
    let isCurrent = true
    const read = () =>
      store.loadAll().then((loaded) => {
        if (isCurrent && loaded) setNotesToSelf(loaded)
      })
    const unsubscribe = store.subscribe(() => {
      const cached = store.cachedAll()
      if (cached) setNotesToSelf(cached)
      // Erased with the wallet: nothing is held for the account any more
      else read()
    })
    read()
    return () => {
      isCurrent = false
      unsubscribe()
    }
  }, [store])

  return notesToSelf
}
