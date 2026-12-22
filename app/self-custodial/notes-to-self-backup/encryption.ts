/**
 * The cloud copy of an account's notes to self: a third file in the app's hidden cloud folder,
 * next to the seed backup and the recovery bundle, encrypted with a key derived from the seed.
 * Anyone able to decrypt it already holds the seed, so it is exactly as protected as the seed
 * backup beside it, and no password is ever asked for.
 *
 * The plain envelope holds only what matching the file needs; payment ids and notes are inside
 * the encrypted data.
 */

import { decryptAesGcm, encryptAesGcm } from "@app/utils/crypto"

import { deriveSeedEncryptionKeyHex } from "../recovery-bundle/identity"
import {
  isRecordOfNotesToSelf,
  type StoredNoteToSelf,
} from "../storage/transaction-notes-to-self"

export const NOTES_TO_SELF_BACKUP_SCHEMA = "blink.transaction-notes-backup.v1"
const NOTES_TO_SELF_SCHEMA = "blink.transaction-notes.v1"
/** Independent of the bundle's key and of every key that controls funds. */
export const NOTES_TO_SELF_ENCRYPTION_CONTEXT = "blink.transaction-notes.v1"

const CIPHER = "AES-128-GCM" as const
const KEY_DERIVATION = "hmac-sha256-seed" as const
const GCM_IV_LENGTH = 12

/**
 * Named by the wallet identity public key, the same on every device (the local account id is
 * random per install). Never starts with `blink-spark-backup-`: cloud restore finds seed
 * backups by that prefix and would list this file as a wallet.
 */
export const getNotesToSelfBackupFilename = (
  networkLabel: string,
  walletIdentityPublicKey: string,
): string =>
  `blink-spark-transaction-notes-${networkLabel.toLowerCase()}-${walletIdentityPublicKey}.json`

export const deriveNotesToSelfBackupKeyHex = (mnemonic: string): Promise<string> =>
  deriveSeedEncryptionKeyHex(mnemonic, NOTES_TO_SELF_ENCRYPTION_CONTEXT)

type WalletMatch = { network: string; walletIdentityPublicKey: string }

type NotesToSelfBackupPayload = WalletMatch & {
  schema: typeof NOTES_TO_SELF_BACKUP_SCHEMA
  encrypted: true
  cipher: typeof CIPHER
  /** key = first 16 bytes of HMAC-SHA256(bip39 seed, context), hex */
  keyDerivation: typeof KEY_DERIVATION
  context: typeof NOTES_TO_SELF_ENCRYPTION_CONTEXT
  iv: string
  data: string
}

type NotesToSelfBackup = WalletMatch & {
  schema: typeof NOTES_TO_SELF_SCHEMA
  notes: Record<string, StoredNoteToSelf>
}

export const NotesToSelfBackupErrorReason = {
  InvalidPayload: "invalid-payload",
  UnsupportedSchema: "unsupported-schema",
  DecryptFailed: "decrypt-failed",
  WalletMismatch: "wallet-mismatch",
} as const

export type NotesToSelfBackupErrorReason =
  (typeof NotesToSelfBackupErrorReason)[keyof typeof NotesToSelfBackupErrorReason]

export class NotesToSelfBackupError extends Error {
  constructor(
    readonly reason: NotesToSelfBackupErrorReason,
    message: string,
  ) {
    super(message)
    this.name = "NotesToSelfBackupError"
  }
}

export const buildNotesToSelfBackupPayload = (
  notes: Record<string, StoredNoteToSelf>,
  wallet: WalletMatch,
  keyHex: string,
): string => {
  const backup: NotesToSelfBackup = { schema: NOTES_TO_SELF_SCHEMA, ...wallet, notes }
  const { data, iv } = encryptAesGcm(JSON.stringify(backup), keyHex, {
    ivLength: GCM_IV_LENGTH,
  })
  const payload: NotesToSelfBackupPayload = {
    schema: NOTES_TO_SELF_BACKUP_SCHEMA,
    encrypted: true,
    cipher: CIPHER,
    keyDerivation: KEY_DERIVATION,
    context: NOTES_TO_SELF_ENCRYPTION_CONTEXT,
    ...wallet,
    iv,
    data,
  }
  return JSON.stringify(payload)
}

const fail = (reason: NotesToSelfBackupErrorReason, message: string): never => {
  throw new NotesToSelfBackupError(reason, message)
}

const parseJson = (raw: string, what: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return fail(NotesToSelfBackupErrorReason.InvalidPayload, `${what} is not valid JSON`)
  }
}

/**
 * The notes in a cloud file, checked against the wallet it must belong to. Throws a
 * {@link NotesToSelfBackupError} for a file that is not one, has a newer schema, won't
 * decrypt with this seed or belongs to another wallet: such a file is never read or
 * written over.
 */
export const decryptNotesToSelfBackupPayload = (
  raw: string,
  wallet: WalletMatch,
  keyHex: string,
): Record<string, StoredNoteToSelf> => {
  const payload = parseJson(
    raw,
    "Notes to self backup",
  ) as Partial<NotesToSelfBackupPayload>
  if (payload.schema !== NOTES_TO_SELF_BACKUP_SCHEMA || payload.cipher !== CIPHER) {
    fail(
      NotesToSelfBackupErrorReason.UnsupportedSchema,
      `Unsupported notes to self backup schema/cipher: ${String(payload.schema)}/${String(payload.cipher)}`,
    )
  }
  if (typeof payload.iv !== "string" || typeof payload.data !== "string") {
    fail(
      NotesToSelfBackupErrorReason.InvalidPayload,
      "Notes to self backup has no iv/data",
    )
  }

  let plaintext = ""
  try {
    plaintext = decryptAesGcm({
      data: payload.data ?? "",
      iv: payload.iv ?? "",
      key: keyHex,
    })
  } catch (err) {
    fail(
      NotesToSelfBackupErrorReason.DecryptFailed,
      `Notes to self backup decrypt failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }

  const backup = parseJson(
    plaintext,
    "Decrypted notes to self",
  ) as Partial<NotesToSelfBackup>
  if (backup.schema !== NOTES_TO_SELF_SCHEMA) {
    fail(
      NotesToSelfBackupErrorReason.UnsupportedSchema,
      `Unexpected notes to self schema: ${String(backup.schema)}`,
    )
  }
  if (!isRecordOfNotesToSelf(backup.notes)) {
    return fail(NotesToSelfBackupErrorReason.InvalidPayload, "Notes to self malformed")
  }
  // The envelope is not authenticated; the encrypted copy of the same fields is.
  const isThisWallet =
    backup.network === wallet.network &&
    backup.walletIdentityPublicKey === wallet.walletIdentityPublicKey &&
    payload.network === wallet.network &&
    payload.walletIdentityPublicKey === wallet.walletIdentityPublicKey
  if (!isThisWallet) {
    fail(
      NotesToSelfBackupErrorReason.WalletMismatch,
      "Notes to self backup is another wallet's",
    )
  }
  return backup.notes
}
