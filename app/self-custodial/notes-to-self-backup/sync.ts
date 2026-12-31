/**
 * Backs an account's notes to self up to the cloud, next to its seed backup. Every sync is
 * download → merge → upload: the cloud file is downloaded, merged with this device's notes
 * (the newer edit of each note wins), the result is saved here, and only then is the whole map
 * uploaded. Nothing is uploaded without merging first, so a phone that wrote notes before cloud
 * backup was turned on, a file left by an earlier install and two phones on one wallet all
 * keep every note.
 *
 * A note is always saved on the phone first; the upload never replaces that save. Each upload
 * carries the whole map, and only a confirmed upload records the version it carried, so a
 * note saved meanwhile, or an upload cut off by a killed app, stays owed and goes up with the
 * next sync. The providers replace the file whole, so a cut-off upload leaves the previous
 * complete file in place.
 *
 * Silent: no UI, no password (the key comes from the seed), Android only with a silent Google
 * sign-in.
 */

import { CloudBackupErrorReason } from '@app/types/cloud-backup';
import { recordAppError } from '@app/utils/error-reporting';
import type { Network } from '@breeztech/breez-sdk-spark-react-native';

import { networkLabelFor } from '../config';
import { isCloudSeedBackupCompleted, readBackupStateFor } from '../providers/backup-state';
import {
  attemptSilentCloudDownload,
  attemptSilentCloudUpload,
  type SilentCloudResult,
} from '../recovery-bundle/cloud';
import { deriveIdentityKeyPair } from '../recovery-bundle/identity';
import { isAccountDeletedForRefresh, withAccountCloudLock } from '../recovery-bundle/refresh';
import {
  isTransactionNotesToSelfSyncDue,
  markTransactionNotesToSelfCloudSynced,
  mergeCloudTransactionNotesToSelf,
  readTransactionNotesToSelf,
  type StoredNoteToSelf,
} from '../storage/transaction-notes-to-self';

import {
  buildNotesToSelfBackupPayload,
  decryptNotesToSelfBackupPayload,
  deriveNotesToSelfBackupKeyHex,
  getNotesToSelfBackupFilename,
  NotesToSelfBackupError,
} from './encryption';

export const NotesToSelfSyncResult = {
  /** The cloud holds every note this device has. */
  Synced: 'synced',
  /** Nothing owed: no save since the last confirmed upload. */
  NotDue: 'not-due',
  /** Not for this account now: no cloud seed backup, notes unreadable, account deleted. */
  Skipped: 'skipped',
  /** The cloud couldn't be reached or refused; the sync stays owed. */
  Failed: 'failed',
  /** The cloud file can't be read: never overwritten, no sync this session. */
  Blocked: 'blocked',
} as const;

export type NotesToSelfSyncResult =
  (typeof NotesToSelfSyncResult)[keyof typeof NotesToSelfSyncResult];

export type SyncNotesToSelfParams = {
  accountId: string;
  network: Network;
  mnemonic: string;
  /** Downloads and merges even when nothing is owed: once per app start, so notes another
   *  phone on the same wallet added come in. */
  force?: boolean;
};

/** User or device states, never defects: the same set the bundle's silent sync expects. */
const EXPECTED_SILENT_CLOUD_REASONS: ReadonlySet<CloudBackupErrorReason> = new Set([
  CloudBackupErrorReason.Auth,
  CloudBackupErrorReason.PermissionDenied,
  CloudBackupErrorReason.Cancelled,
  CloudBackupErrorReason.Transient,
]);

const recordSilentCloudFailure = (
  failure: Extract<SilentCloudResult, { success: false }>,
  operation: string,
): void => {
  const error =
    failure.error instanceof Error
      ? failure.error
      : new Error(`[notes-to-self] silent cloud ${operation} failed: ${failure.reason}`);
  recordAppError(error, {
    expected: EXPECTED_SILENT_CLOUD_REASONS.has(failure.reason),
    dedupKey: `notes-to-self-cloud-${operation}`,
  });
};

/** Accounts and networks whose cloud file can't be read, for the rest of this session. */
const blockedFiles = new Set<string>();

export const resetNotesToSelfSyncForTests = (): void => blockedFiles.clear();

const hexEncode = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

const isSameNotes = (
  a: Record<string, StoredNoteToSelf>,
  b: Record<string, StoredNoteToSelf>,
): boolean => {
  const ids = Object.keys(a);
  return (
    ids.length === Object.keys(b).length &&
    ids.every(
      (id) =>
        Object.hasOwn(b, id) && a[id].text === b[id].text && a[id].updatedAt === b[id].updatedAt,
    )
  );
};

const runSync = async ({
  accountId,
  network,
  mnemonic,
  force = false,
}: SyncNotesToSelfParams): Promise<NotesToSelfSyncResult> => {
  const blockKey = `${accountId}:${networkLabelFor(network)}`;
  if (blockedFiles.has(blockKey)) return NotesToSelfSyncResult.Blocked;
  if (!isCloudSeedBackupCompleted(await readBackupStateFor(accountId))) {
    return NotesToSelfSyncResult.Skipped;
  }

  const local = await readTransactionNotesToSelf(accountId);
  if (!local) return NotesToSelfSyncResult.Skipped;
  if (!force && !isTransactionNotesToSelfSyncDue(local)) {
    return NotesToSelfSyncResult.NotDue;
  }

  const { publicKey } = await deriveIdentityKeyPair(mnemonic, network);
  const wallet = {
    network: networkLabelFor(network),
    walletIdentityPublicKey: hexEncode(publicKey),
  };
  const fileName = getNotesToSelfBackupFilename(wallet.network, wallet.walletIdentityPublicKey);
  const keyHex = await deriveNotesToSelfBackupKeyHex(mnemonic);

  const download = await attemptSilentCloudDownload(fileName);
  if (!download.success) {
    recordSilentCloudFailure(download, 'download');
    return NotesToSelfSyncResult.Failed;
  }

  let cloudNotes: Record<string, StoredNoteToSelf> = {};
  if (download.content !== null) {
    try {
      cloudNotes = decryptNotesToSelfBackupPayload(download.content, wallet, keyHex);
    } catch (err) {
      if (!(err instanceof NotesToSelfBackupError)) throw err;
      blockedFiles.add(blockKey);
      recordAppError(err, { dedupKey: `notes-to-self-cloud-file-${err.reason}` });
      return NotesToSelfSyncResult.Blocked;
    }
  }

  const isDeleted = () => isAccountDeletedForRefresh(accountId);
  const merged = await mergeCloudTransactionNotesToSelf(accountId, cloudNotes, isDeleted);
  if (!merged) return NotesToSelfSyncResult.Skipped;

  // Nothing to upload: the cloud already holds these notes, or neither side has any
  const isCloudCurrent =
    download.content === null
      ? Object.keys(merged.notes).length === 0
      : isSameNotes(cloudNotes, merged.notes);
  if (!isCloudCurrent) {
    // Checked right before the notes leave the device: the account may be going.
    if (isDeleted()) return NotesToSelfSyncResult.Skipped;
    const payload = buildNotesToSelfBackupPayload(merged.notes, wallet, keyHex);
    const upload = await attemptSilentCloudUpload(payload, fileName, download.fileId);
    if (!upload.success) {
      recordSilentCloudFailure(upload, 'upload');
      return NotesToSelfSyncResult.Failed;
    }
  }

  await markTransactionNotesToSelfCloudSynced(accountId, merged.version, isDeleted);
  return NotesToSelfSyncResult.Synced;
};

/**
 * One sync of the account's notes to self with the cloud backup. Runs under the account's
 * cloud lock, one cloud operation at a time per account and network and none once the account
 * is marked deleted; resolves to Skipped then. Never throws.
 */
export const syncTransactionNotesToSelf = async (
  params: SyncNotesToSelfParams,
): Promise<NotesToSelfSyncResult> => {
  try {
    const result = await withAccountCloudLock(params.accountId, params.network, () =>
      runSync(params),
    );
    return result ?? NotesToSelfSyncResult.Skipped;
  } catch (err) {
    recordAppError(err instanceof Error ? err : new Error(String(err)), {
      dedupKey: 'notes-to-self-cloud-sync',
    });
    return NotesToSelfSyncResult.Failed;
  }
};
