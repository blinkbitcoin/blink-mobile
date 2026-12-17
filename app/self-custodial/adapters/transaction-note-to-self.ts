import { type TransactionNoteToSelfStore } from "@app/types/transaction-note-to-self"

import {
  peekTransactionNotesToSelf,
  readTransactionNotesToSelf,
  type TransactionNotesToSelf,
  writeTransactionNoteToSelf,
} from "../storage/transaction-notes-to-self"

/** Only the map's own text: an id like "constructor" must not read the object's prototype. */
const noteToSelfOf = (notesToSelf: TransactionNotesToSelf | undefined, txId: string) => {
  if (!notesToSelf) return undefined
  const noteToSelf = Object.prototype.hasOwnProperty.call(notesToSelf, txId)
    ? notesToSelf[txId]
    : ""
  return typeof noteToSelf === "string" ? noteToSelf : ""
}

/** A {@link TransactionNoteToSelfStore} over the account's encrypted notes to self on this device. */
export const createSelfCustodialTransactionNoteToSelfStore = (
  accountId: string,
): TransactionNoteToSelfStore => ({
  load: async (txId) => noteToSelfOf(await readTransactionNotesToSelf(accountId), txId),
  cached: (txId) => noteToSelfOf(peekTransactionNotesToSelf(accountId), txId),
  save: (txId, noteToSelf) => writeTransactionNoteToSelf(accountId, txId, noteToSelf),
})
