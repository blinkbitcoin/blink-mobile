import { readString, remove, saveString } from "@app/utils/storage"

/**
 * Whether an account has told the user that its notes to self stay on this phone. One flag
 * per account: each account backs up on its own, so what the notice says differs between
 * them (blink-wip#2740). App storage, so a reinstall clears it along with the notes it warns
 * about.
 */
const noticeSeenKeyFor = (accountId: string) =>
  `selfCustodialTransactionNoteToSelfNoticeSeen:${accountId}`

/** A read that fails answers "seen": the notice is a courtesy, never worth repeating. */
export const hasSeenTransactionNoteToSelfNotice = async (
  accountId: string,
): Promise<boolean> => {
  const read = await readString(noticeSeenKeyFor(accountId))
  return read.status !== "absent"
}

export const markTransactionNoteToSelfNoticeSeen = (
  accountId: string,
): Promise<boolean> => saveString(noticeSeenKeyFor(accountId), "1")

/** Forgets the flag when the account leaves the device. Never throws. */
export const removeTransactionNoteToSelfNoticeSeen = (accountId: string): Promise<void> =>
  remove(noticeSeenKeyFor(accountId))
