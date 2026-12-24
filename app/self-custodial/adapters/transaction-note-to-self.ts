import { type TransactionNoteToSelfStore } from "@app/types/transaction-note-to-self"

import {
  peekTransactionNotesToSelf,
  readTransactionNotesToSelf,
  subscribeTransactionNotesToSelf,
  type TransactionNotesToSelf,
  writeTransactionNoteToSelf,
} from "../storage/transaction-notes-to-self"

/** Only the map's own entries: an id like "constructor" must not read the object's prototype.
 *  A cleared note's marker reads as no note. */
const noteToSelfOf = (notesToSelf: TransactionNotesToSelf | undefined, txId: string) => {
  if (!notesToSelf) return undefined
  if (!Object.prototype.hasOwnProperty.call(notesToSelf.notes, txId)) return ""
  return notesToSelf.notes[txId].text
}

/** The notes to self that have text, by payment id. A cleared note's marker is left out. */
const notesToSelfByIdOf = (notesToSelf: TransactionNotesToSelf | undefined) => {
  if (!notesToSelf) return undefined
  const byId = new Map<string, string>()
  Object.entries(notesToSelf.notes).forEach(([txId, { text }]) => {
    if (text) byId.set(txId, text)
  })
  return byId
}

/** A {@link TransactionNoteToSelfStore} over the account's encrypted notes to self on this device. */
export const createSelfCustodialTransactionNoteToSelfStore = (
  accountId: string,
): TransactionNoteToSelfStore => ({
  load: async (txId) => noteToSelfOf(await readTransactionNotesToSelf(accountId), txId),
  cached: (txId) => noteToSelfOf(peekTransactionNotesToSelf(accountId), txId),
  save: (txId, noteToSelf) => writeTransactionNoteToSelf(accountId, txId, noteToSelf),
  loadAll: async () => notesToSelfByIdOf(await readTransactionNotesToSelf(accountId)),
  cachedAll: () => notesToSelfByIdOf(peekTransactionNotesToSelf(accountId)),
  subscribe: (onChange) =>
    subscribeTransactionNotesToSelf((changedAccountId) => {
      if (changedAccountId === accountId) onChange()
    }),
})
