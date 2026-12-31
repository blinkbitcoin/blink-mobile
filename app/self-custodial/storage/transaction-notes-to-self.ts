import { decryptAesGcm, encryptAesGcm, generateRandomHexKey } from '@app/utils/crypto';
import { recordAppError } from '@app/utils/error-reporting';
import { secureRead, secureRemove, secureWrite } from '@app/utils/storage/secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ACCESSIBLE } from 'react-native-keychain';

/**
 * A self-custodial account's notes to self: one AES-GCM encrypted map per account in
 * app storage, its key in the keychain on this device only. The keychain holds one small
 * key, not a list that grows with every payment, and the note text is never on disk in
 * the clear.
 *
 * The key is never synced or restored elsewhere, so the notes to self survive app updates but not
 * a reinstall, and never show on another device. They are left out of the recovery bundle
 * and the seed backup; blink-wip#2740 backs them up in a cloud file of their own.
 *
 * Each note keeps the time it was last changed, a cleared note stays behind as an empty
 * marker, and every save raises the account's version in the same write: what a merge with
 * another copy of the notes (the cloud backup, blink-wip#2740) needs to pick the newer edit
 * and to tell what is still owed.
 */

const fileKeyFor = (accountId: string) => `selfCustodialTransactionNotesToSelf:${accountId}`;
const keySlotFor = (accountId: string) => `selfCustodialTransactionNotesToSelfKey:${accountId}`;

/** One payment's note to self. Cleared, it keeps "" and its time, so no other copy brings it back. */
export type StoredNoteToSelf = { text: string; updatedAt: number };

export type TransactionNotesToSelf = {
  /** Raised by every save, in the same write as the note. */
  version: number;
  /** The version the cloud backup last confirmed holding. Absent until the first sync, so
   *  that one downloads whatever an earlier install left there. */
  cloudSyncedVersion?: number;
  notes: Record<string, StoredNoteToSelf>;
};

const emptyNotesToSelf = (): TransactionNotesToSelf => ({ version: 0, notes: {} });

type EncryptedNotesToSelf = { iv: string; data: string };

const isEncryptedNotesToSelf = (value: unknown): value is EncryptedNotesToSelf =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Record<string, unknown>).iv === 'string' &&
  typeof (value as Record<string, unknown>).data === 'string';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStoredNoteToSelf = (value: unknown): value is StoredNoteToSelf =>
  isRecord(value) &&
  typeof value.text === 'string' &&
  typeof value.updatedAt === 'number' &&
  Number.isFinite(value.updatedAt);

const isVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isTransactionNotesToSelf = (value: unknown): value is TransactionNotesToSelf =>
  isRecord(value) &&
  isVersion(value.version) &&
  (value.cloudSyncedVersion === undefined || isVersion(value.cloudSyncedVersion)) &&
  isRecordOfNotesToSelf(value.notes);

/** A map of payment ids to stored notes, as kept here and in the cloud backup. */
export const isRecordOfNotesToSelf = (value: unknown): value is Record<string, StoredNoteToSelf> =>
  isRecord(value) && Object.values(value).every(isStoredNoteToSelf);

/** Plain text by payment, as saved before notes carried a time: they count as the oldest. */
const isUntimedNotesToSelf = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every((text) => typeof text === 'string');

const toNotesToSelf = (value: unknown): TransactionNotesToSelf | undefined => {
  if (isTransactionNotesToSelf(value)) return value;
  if (!isUntimedNotesToSelf(value)) return undefined;
  return {
    version: 0,
    notes: Object.fromEntries(
      Object.entries(value).map(([txId, text]) => [txId, { text, updatedAt: 0 }]),
    ),
  };
};

const toError = (err: unknown, what: string) =>
  err instanceof Error ? err : new Error(`${what}: ${err}`);

/**
 * `unavailable` covers both a keychain that can't be read yet (before the first unlock)
 * and a file that won't decrypt. Neither may be written over: the key or the notes to self could
 * still be there and readable later.
 */
type NotesToSelfRead =
  | { status: 'ok'; notesToSelf: TransactionNotesToSelf; key: string | undefined }
  | { status: 'unavailable' };

const readWithKey = async (accountId: string): Promise<NotesToSelfRead> => {
  const key = await secureRead(keySlotFor(accountId));
  if (key.status === 'failed') return { status: 'unavailable' };

  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(fileKeyFor(accountId));
  } catch (err) {
    recordAppError(toError(err, 'Transaction notes to self read failed'));
    return { status: 'unavailable' };
  }

  if (key.status === 'absent') {
    // A file without its key is unreadable for good (a reinstall on iOS keeps app
    // storage only through a restore): drop it, and the next note to self starts a fresh key.
    if (raw !== null) await AsyncStorage.removeItem(fileKeyFor(accountId)).catch(() => {});
    return { status: 'ok', notesToSelf: emptyNotesToSelf(), key: undefined };
  }

  if (raw === null) return { status: 'ok', notesToSelf: emptyNotesToSelf(), key: key.value };

  try {
    const stored: unknown = JSON.parse(raw);
    if (!isEncryptedNotesToSelf(stored))
      throw new Error('Transaction notes to self file malformed');
    const notesToSelf = toNotesToSelf(JSON.parse(decryptAesGcm({ ...stored, key: key.value })));
    if (!notesToSelf) throw new Error('Transaction notes to self malformed');
    return { status: 'ok', notesToSelf, key: key.value };
  } catch (err) {
    recordAppError(toError(err, 'Transaction notes to self decrypt failed'));
    return { status: 'unavailable' };
  }
};

/**
 * What this session has read, by account. The keychain read behind every first read
 * takes a noticeable moment on Android, so a details screen draws its note to self from here
 * instead of waiting. Every write keeps it in step, and the wallet's removal drops it.
 * Only a readable result is kept, so an unavailable one is tried again next time. The
 * key is never kept: a write reads it from the keychain again.
 */
const cache = new Map<string, TransactionNotesToSelf>();
const pendingReads = new Map<string, Promise<NotesToSelfRead>>();

/** Told the account whenever what this session holds for it changes: read, written or erased. */
type NotesToSelfListener = (accountId: string) => void;
const changeListeners = new Set<NotesToSelfListener>();

const remember = (accountId: string, notesToSelf: TransactionNotesToSelf) => {
  cache.set(accountId, notesToSelf);
  for (const listener of changeListeners) listener(accountId);
};

/** Calls `listener` with the account each time its notes to self change; returns the unsubscribe. */
export const subscribeTransactionNotesToSelf = (listener: NotesToSelfListener): (() => void) => {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
};

const readCached = (accountId: string): Promise<NotesToSelfRead> => {
  const cached = cache.get(accountId);
  if (cached) return Promise.resolve({ status: 'ok', notesToSelf: cached, key: undefined });

  const pending = pendingReads.get(accountId);
  if (pending) return pending;

  const read: Promise<NotesToSelfRead> = readWithKey(accountId).then((result) => {
    // A write or a removal while this was reading has made it stale: keep nothing.
    if (pendingReads.get(accountId) !== read) return result;
    pendingReads.delete(accountId);
    if (result.status === 'ok') remember(accountId, result.notesToSelf);
    return result;
  });
  pendingReads.set(accountId, read);
  return read;
};

/** The account's notes to self, or undefined when they can't be read right now. Never throws. */
export const readTransactionNotesToSelf = async (
  accountId: string,
): Promise<TransactionNotesToSelf | undefined> => {
  const read = await readCached(accountId);
  return read.status === 'ok' ? read.notesToSelf : undefined;
};

/** The account's notes to self if this session has read them already, without waiting. */
export const peekTransactionNotesToSelf = (accountId: string): TransactionNotesToSelf | undefined =>
  cache.get(accountId);

/** Reads the account's notes to self ahead of time, so the first details screen has them. */
export const preloadTransactionNotesToSelf = (accountId: string): Promise<void> =>
  readCached(accountId).then(() => {});

export const resetTransactionNotesToSelfCacheForTests = (): void => {
  cache.clear();
  pendingReads.clear();
  changeListeners.clear();
};

/** One write at a time per account, so two quick edits can't land over each other. */
const writeQueues = new Map<string, Promise<unknown>>();

const enqueue = <T>(accountId: string, task: () => Promise<T>): Promise<T> => {
  const previous = writeQueues.get(accountId) ?? Promise.resolve();
  const next = previous.then(task, task);
  writeQueues.set(
    accountId,
    next.catch(() => {}),
  );
  return next;
};

type SavedListener = (accountId: string) => void;

const savedListeners = new Set<SavedListener>();

/** Told after each note the user saves, so the cloud backup can follow. */
export const onTransactionNoteToSelfSaved = (listener: SavedListener): (() => void) => {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
};

/** Encrypts and stores the account's notes, making the key on the first write. Whether it
 *  was stored; never throws. Keeps the session copy in step and drops any read in flight. */
const persist = async (
  accountId: string,
  existingKey: string | undefined,
  notesToSelf: TransactionNotesToSelf,
): Promise<boolean> => {
  try {
    let key = existingKey;
    if (!key) {
      key = generateRandomHexKey();
      const written = await secureWrite(
        keySlotFor(accountId),
        key,
        ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      );
      if (!written) return false;
    }
    const encrypted = encryptAesGcm(JSON.stringify(notesToSelf), key);
    await AsyncStorage.setItem(fileKeyFor(accountId), JSON.stringify(encrypted));
    pendingReads.delete(accountId);
    remember(accountId, notesToSelf);
    return true;
  } catch (err) {
    recordAppError(toError(err, 'Transaction notes to self write failed'));
    return false;
  }
};

/** Later than the note's last change even if the clock went back, so this edit stays the newer one. */
const nextUpdatedAt = (previous: StoredNoteToSelf | undefined): number =>
  Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);

/**
 * Stores `noteToSelf` for `txId`; an empty one clears it, leaving a marker. Whether it was
 * stored; never throws. Expects a sanitised note to self.
 */
export const writeTransactionNoteToSelf = (
  accountId: string,
  txId: string,
  noteToSelf: string,
): Promise<boolean> =>
  enqueue(accountId, async () => {
    const read = await readWithKey(accountId);
    if (read.status === 'unavailable') return false;

    const current = read.notesToSelf;
    const previous = Object.hasOwn(current.notes, txId) ? current.notes[txId] : undefined;
    // Unchanged, or clearing a note that was never written: nothing to store, no key to make
    if ((previous?.text ?? '') === noteToSelf) return true;

    const notesToSelf: TransactionNotesToSelf = {
      ...current,
      version: current.version + 1,
      notes: {
        ...current.notes,
        [txId]: { text: noteToSelf, updatedAt: nextUpdatedAt(previous) },
      },
    };

    const stored = await persist(accountId, read.key, notesToSelf);
    if (stored) for (const listener of savedListeners) listener(accountId);
    return stored;
  });

/** Whether the cloud backup is owed a sync: never synced on this install, or saved since. */
export const isTransactionNotesToSelfSyncDue = (notesToSelf: TransactionNotesToSelf) =>
  notesToSelf.cloudSyncedVersion === undefined ||
  notesToSelf.version > notesToSelf.cloudSyncedVersion;

/** Per payment, the newer edit wins; a tie keeps this device's. Markers count as edits. */
export const mergeTransactionNotesToSelf = (
  local: Record<string, StoredNoteToSelf>,
  remote: Record<string, StoredNoteToSelf>,
): Record<string, StoredNoteToSelf> => {
  const merged = { ...local };
  Object.entries(remote).forEach(([txId, note]) => {
    const own = Object.hasOwn(local, txId) ? local[txId] : undefined;
    if (!own || note.updatedAt > own.updatedAt) merged[txId] = note;
  });
  return merged;
};

/**
 * Merges the cloud backup's notes into this device's and stores the result, raising the
 * version when the cloud brought something new. Answers what an upload should carry, or
 * undefined when the notes can't be read or written, or `isCancelled` says to stop (the
 * account is being deleted). Queued with the saves, so none of them is lost to the merge.
 */
export const mergeCloudTransactionNotesToSelf = (
  accountId: string,
  cloudNotes: Record<string, StoredNoteToSelf>,
  isCancelled: () => boolean,
): Promise<TransactionNotesToSelf | undefined> =>
  enqueue(accountId, async () => {
    const read = await readWithKey(accountId);
    if (read.status === 'unavailable' || isCancelled()) return undefined;

    const current = read.notesToSelf;
    const notes = mergeTransactionNotesToSelf(current.notes, cloudNotes);
    const isChanged = Object.keys(notes).some((txId) => notes[txId] !== current.notes[txId]);
    if (!isChanged) return current;

    const merged = { ...current, version: current.version + 1, notes };
    return (await persist(accountId, read.key, merged)) ? merged : undefined;
  });

/**
 * Records that the cloud backup holds `version`. A save made while it uploaded has a higher
 * version, so it stays owed. Whether it was recorded; never throws.
 */
export const markTransactionNotesToSelfCloudSynced = (
  accountId: string,
  version: number,
  isCancelled: () => boolean,
): Promise<boolean> =>
  enqueue(accountId, async () => {
    const read = await readWithKey(accountId);
    if (read.status === 'unavailable' || isCancelled()) return false;
    const current = read.notesToSelf;
    if ((current.cloudSyncedVersion ?? -1) >= version) return true;
    return persist(accountId, read.key, { ...current, cloudSyncedVersion: version });
  });

const forget = (accountId: string) => {
  cache.delete(accountId);
  pendingReads.delete(accountId);
  for (const listener of changeListeners) listener(accountId);
};

/**
 * Erases the account's notes to self and their key, when the wallet leaves the device. Queued
 * behind any write still landing, so a save in flight can't bring them back after it.
 */
export const removeTransactionNotesToSelf = (accountId: string): Promise<void> => {
  forget(accountId);
  return enqueue(accountId, async () => {
    forget(accountId);
    await AsyncStorage.removeItem(fileKeyFor(accountId));
    await secureRemove(keySlotFor(accountId));
  });
};
