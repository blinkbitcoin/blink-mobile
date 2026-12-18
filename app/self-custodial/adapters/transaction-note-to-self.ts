import { type TransactionNoteToSelfStore } from "@app/types/transaction-note-to-self"

import {
  peekTransactionNotesToSelf,
  readTransactionNotesToSelf,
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

/** A {@link TransactionNoteToSelfStore} over the account's encrypted notes to self on this device. */
export const createSelfCustodialTransactionNoteToSelfStore = (
  accountId: string,
): TransactionNoteToSelfStore => ({
  load: async (txId) => noteToSelfOf(await readTransactionNotesToSelf(accountId), txId),
  cached: (txId) => noteToSelfOf(peekTransactionNotesToSelf(accountId), txId),
  save: (txId, noteToSelf) => writeTransactionNoteToSelf(accountId, txId, noteToSelf),
})
