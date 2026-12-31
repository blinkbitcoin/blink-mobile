/**
 * The private note a user adds to a payment ("Add note to self"). Never sent with the
 * payment and never shown to the other side: only the account that wrote it reads it.
 */

/** The longest note to self the field accepts and a store keeps. */
export const TRANSACTION_NOTE_TO_SELF_MAX_LENGTH = 140;

/**
 * Where an account's notes to self live. Self-custodial keeps them encrypted on this device
 * (`app/self-custodial/adapters/transaction-note-to-self.ts`); custodial has no store until the
 * backend saves them, so its note to self lasts only while the screen is open.
 */
export type TransactionNoteToSelfStore = {
  /** The note to self, "" when there is none, or undefined when the store can't be read now. */
  load: (txId: string) => Promise<string | undefined>;
  /** The note to self without waiting, when the store already holds it in memory; else undefined. */
  cached: (txId: string) => string | undefined;
  /** Whether the note to self was stored. An empty one clears it. */
  save: (txId: string, noteToSelf: string) => Promise<boolean>;
  /** Every note to self by payment id, empty ones left out; undefined when the store can't be read now. */
  loadAll: () => Promise<ReadonlyMap<string, string> | undefined>;
  /** The same without waiting, when the store already holds them in memory; else undefined. */
  cachedAll: () => ReadonlyMap<string, string> | undefined;
  /** Calls `onChange` whenever the notes to self change; returns the unsubscribe. */
  subscribe: (onChange: () => void) => () => void;
};

/** The self-custodial note popup's two versions: without a cloud backup, and with one (cloud restores included). */
export const NoteToSelfNotice = {
  OnThisPhone: 'on-this-phone',
  BackedUp: 'backed-up',
} as const;

export type NoteToSelfNotice = (typeof NoteToSelfNotice)[keyof typeof NoteToSelfNotice];
