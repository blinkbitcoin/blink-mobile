import { toError } from '@app/utils/error-reporting';

/**
 * What a storage failure can be told apart into, and how.
 *
 * The native modules hand JavaScript a message and nothing else: async-storage 3 wraps it
 * in an `AsyncStorageError` whose only extra is a coarse type ("LegacyStorageException"
 * for every failure of the default store), so there is no code, no domain and no cause to
 * branch on. Matching the message is therefore the only option
 * available, not a shortcut, which is why the set below is deliberately small: it names
 * the one failure a user can act on and refuses to guess at the rest.
 *
 * The markers are read off the async-storage version pinned below. They are that version's
 * wording, so an upgrade has to re-derive them — the spec asserts the pin against the
 * installed package and fails when it moves, which is the reminder to come back here.
 */
export const StorageFailure = {
  /** The device has no room left. The user can fix this one themselves. */
  OutOfSpace: 'out-of-space',
  /**
   * Anything else, including the case that matters most: a store that is merely busy and
   * one that is corrupt beyond repair cannot be told apart by their wording, so nothing may
   * be concluded about how permanent this is from the message alone.
   */
  Unknown: 'unknown',
} as const;

export type StorageFailure = (typeof StorageFailure)[keyof typeof StorageFailure];

/** Exported so the spec asserts against this value rather than restating it: two copies of
 *  the same fact drift, and the drift is exactly what the pin exists to catch. */
export const PINNED_ASYNC_STORAGE_VERSION = '3.1.1';

/** What a storage write answers with. The boolean alone loses the one thing the user can
 *  act on, a full disk, so the kind travels with it. Null unless the write failed. */
export type StorageWriteResult = {
  isSaved: boolean;
  failure: StorageFailure | null;
};

/**
 * Lowercased fragments that appear when the device is out of room. Only Android reaches
 * them today: in async-storage 3 the default store is Room over SQLite, and its exception
 * handler passes the SQLite message through ("database or disk is full (code 13
 * SQLITE_FULL)"). iOS reports a fixed string that says nothing ("Failed to write value."),
 * so it classifies as Unknown and gets the generic copy. The iOS wordings are kept for the
 * day that changes.
 */
const OUT_OF_SPACE_MARKERS = [
  'sqlite_full',
  'database or disk is full',
  'no space left on device',
  'out of space',
] as const;

export const classifyStorageFailure = (error: unknown): StorageFailure => {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  const isOutOfSpace = OUT_OF_SPACE_MARKERS.some((marker) => normalized.includes(marker));

  return isOutOfSpace ? StorageFailure.OutOfSpace : StorageFailure.Unknown;
};

/**
 * A store write that must abort the operation around it, classified where the store
 * answered. A caller catching a mix of errors can then name a full disk only for a failure
 * that came from storage, never for an unrelated error whose wording happens to contain a
 * marker. The store's message and stack are kept, so a report groups by where the write
 * failed rather than by the hook that re-threw it.
 */
export class StorageWriteError extends Error {
  readonly failure: StorageFailure;

  constructor(storeError: unknown) {
    const original = toError(storeError);
    super(original.message);
    this.name = 'StorageWriteError';
    this.failure = classifyStorageFailure(storeError);
    this.stack = original.stack ?? this.stack;
  }
}
