import AsyncStorage from "@react-native-async-storage/async-storage"
import { ACCESSIBLE } from "react-native-keychain"

import { decryptAesGcm, encryptAesGcm, generateRandomHexKey } from "@app/utils/crypto"
import { recordAppError } from "@app/utils/error-reporting"
import { secureRead, secureRemove, secureWrite } from "@app/utils/storage/secure-store"

/**
 * A self-custodial account's notes to self: one AES-GCM encrypted map per account in
 * app storage, its key in the keychain on this device only. The keychain holds one small
 * key, not a list that grows with every payment, and the note text is never on disk in
 * the clear.
 *
 * The key is never synced or restored elsewhere, so the notes to self survive app updates but not
 * a reinstall, and never show on another device. They are deliberately left out of the
 * recovery bundle and cloud backups.
 */

const fileKeyFor = (accountId: string) =>
  `selfCustodialTransactionNotesToSelf:${accountId}`
const keySlotFor = (accountId: string) =>
  `selfCustodialTransactionNotesToSelfKey:${accountId}`

export type TransactionNotesToSelf = Record<string, string>

type EncryptedNotesToSelf = { iv: string; data: string }

const isEncryptedNotesToSelf = (value: unknown): value is EncryptedNotesToSelf =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Record<string, unknown>).iv === "string" &&
  typeof (value as Record<string, unknown>).data === "string"

const isTransactionNotesToSelf = (value: unknown): value is TransactionNotesToSelf =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((noteToSelf) => typeof noteToSelf === "string")

const toError = (err: unknown, what: string) =>
  err instanceof Error ? err : new Error(`${what}: ${err}`)

/**
 * `unavailable` covers both a keychain that can't be read yet (before the first unlock)
 * and a file that won't decrypt. Neither may be written over: the key or the notes to self could
 * still be there and readable later.
 */
type NotesToSelfRead =
  | { status: "ok"; notesToSelf: TransactionNotesToSelf; key: string | undefined }
  | { status: "unavailable" }

const readWithKey = async (accountId: string): Promise<NotesToSelfRead> => {
  const key = await secureRead(keySlotFor(accountId))
  if (key.status === "failed") return { status: "unavailable" }

  let raw: string | null
  try {
    raw = await AsyncStorage.getItem(fileKeyFor(accountId))
  } catch (err) {
    recordAppError(toError(err, "Transaction notes to self read failed"))
    return { status: "unavailable" }
  }

  if (key.status === "absent") {
    // A file without its key is unreadable for good (a reinstall on iOS keeps app
    // storage only through a restore): drop it, and the next note to self starts a fresh key.
    if (raw !== null) await AsyncStorage.removeItem(fileKeyFor(accountId)).catch(() => {})
    return { status: "ok", notesToSelf: {}, key: undefined }
  }

  if (raw === null) return { status: "ok", notesToSelf: {}, key: key.value }

  try {
    const stored: unknown = JSON.parse(raw)
    if (!isEncryptedNotesToSelf(stored))
      throw new Error("Transaction notes to self file malformed")
    const notesToSelf: unknown = JSON.parse(decryptAesGcm({ ...stored, key: key.value }))
    if (!isTransactionNotesToSelf(notesToSelf))
      throw new Error("Transaction notes to self malformed")
    return { status: "ok", notesToSelf, key: key.value }
  } catch (err) {
    recordAppError(toError(err, "Transaction notes to self decrypt failed"))
    return { status: "unavailable" }
  }
}

/**
 * What this session has read, by account. The keychain read behind every first read
 * takes a noticeable moment on Android, so a details screen draws its note to self from here
 * instead of waiting. Every write keeps it in step, and the wallet's removal drops it.
 * Only a readable result is kept, so an unavailable one is tried again next time. The
 * key is never kept: a write reads it from the keychain again.
 */
const cache = new Map<string, TransactionNotesToSelf>()
const pendingReads = new Map<string, Promise<NotesToSelfRead>>()

const readCached = (accountId: string): Promise<NotesToSelfRead> => {
  const cached = cache.get(accountId)
  if (cached)
    return Promise.resolve({ status: "ok", notesToSelf: cached, key: undefined })

  const pending = pendingReads.get(accountId)
  if (pending) return pending

  const read: Promise<NotesToSelfRead> = readWithKey(accountId).then((result) => {
    // A write or a removal while this was reading has made it stale: keep nothing.
    if (pendingReads.get(accountId) !== read) return result
    pendingReads.delete(accountId)
    if (result.status === "ok") cache.set(accountId, result.notesToSelf)
    return result
  })
  pendingReads.set(accountId, read)
  return read
}

/** The account's notes to self, or undefined when they can't be read right now. Never throws. */
export const readTransactionNotesToSelf = async (
  accountId: string,
): Promise<TransactionNotesToSelf | undefined> => {
  const read = await readCached(accountId)
  return read.status === "ok" ? read.notesToSelf : undefined
}

/** The account's notes to self if this session has read them already, without waiting. */
export const peekTransactionNotesToSelf = (
  accountId: string,
): TransactionNotesToSelf | undefined => cache.get(accountId)

/** Reads the account's notes to self ahead of time, so the first details screen has them. */
export const preloadTransactionNotesToSelf = (accountId: string): Promise<void> =>
  readCached(accountId).then(() => {})

export const resetTransactionNotesToSelfCacheForTests = (): void => {
  cache.clear()
  pendingReads.clear()
}

/** One write at a time per account, so two quick edits can't land over each other. */
const writeQueues = new Map<string, Promise<unknown>>()

const enqueue = <T>(accountId: string, task: () => Promise<T>): Promise<T> => {
  const previous = writeQueues.get(accountId) ?? Promise.resolve()
  const next = previous.then(task, task)
  writeQueues.set(
    accountId,
    next.catch(() => {}),
  )
  return next
}

/**
 * Stores `noteToSelf` for `txId`, or removes it when empty. Whether it was stored; never
 * throws. Expects a sanitised note to self.
 */
export const writeTransactionNoteToSelf = (
  accountId: string,
  txId: string,
  noteToSelf: string,
): Promise<boolean> =>
  enqueue(accountId, async () => {
    const read = await readWithKey(accountId)
    if (read.status === "unavailable") return false

    const notesToSelf = { ...read.notesToSelf }
    if (noteToSelf) notesToSelf[txId] = noteToSelf
    else delete notesToSelf[txId]

    try {
      let key = read.key
      if (!key) {
        if (!noteToSelf) return true
        key = generateRandomHexKey()
        const written = await secureWrite(
          keySlotFor(accountId),
          key,
          ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        )
        if (!written) return false
      }
      const encrypted = encryptAesGcm(JSON.stringify(notesToSelf), key)
      await AsyncStorage.setItem(fileKeyFor(accountId), JSON.stringify(encrypted))
      pendingReads.delete(accountId)
      cache.set(accountId, notesToSelf)
      return true
    } catch (err) {
      recordAppError(toError(err, "Transaction notes to self write failed"))
      return false
    }
  })

const forget = (accountId: string) => {
  cache.delete(accountId)
  pendingReads.delete(accountId)
}

/**
 * Erases the account's notes to self and their key, when the wallet leaves the device. Queued
 * behind any write still landing, so a save in flight can't bring them back after it.
 */
export const removeTransactionNotesToSelf = (accountId: string): Promise<void> => {
  forget(accountId)
  return enqueue(accountId, async () => {
    forget(accountId)
    await AsyncStorage.removeItem(fileKeyFor(accountId))
    await secureRemove(keySlotFor(accountId))
  })
}
