import { readString, remove, saveString } from '@app/utils/storage';

/**
 * What an account has seen of the note to self popup. One flag per account: each account
 * backs up on its own, so the popup differs between them (blink-wip#2740). App storage, so a
 * reinstall clears it along with the notes it warns about.
 *
 * The "on this phone" version, shown without a cloud backup, is never recorded: it comes back
 * once per app session until a cloud backup is on.
 */
export const NoteToSelfNoticeState = {
  Unseen: 'unseen',
  /** "Turn on backup" was tapped. Once that backup completes, the popup is done. */
  TurnOnBackup: 'turn-on-backup',
  /** The "backed up" version was shown: the popup never opens again. */
  Seen: 'seen',
} as const;

export type NoteToSelfNoticeState =
  (typeof NoteToSelfNoticeState)[keyof typeof NoteToSelfNoticeState];

const noticeKeyFor = (accountId: string) =>
  `selfCustodialTransactionNoteToSelfNoticeSeen:${accountId}`;

/** A read that fails answers "seen": the popup is a courtesy, never worth repeating. */
export const readTransactionNoteToSelfNotice = async (
  accountId: string,
): Promise<NoteToSelfNoticeState> => {
  const read = await readString(noticeKeyFor(accountId));
  if (read.status === 'failed') return NoteToSelfNoticeState.Seen;
  if (read.status === 'absent') return NoteToSelfNoticeState.Unseen;
  if (read.value === NoteToSelfNoticeState.TurnOnBackup) return read.value;
  if (read.value === NoteToSelfNoticeState.Seen) return read.value;
  return NoteToSelfNoticeState.Unseen;
};

export const markTransactionNoteToSelfNotice = (
  accountId: string,
  state: typeof NoteToSelfNoticeState.TurnOnBackup | typeof NoteToSelfNoticeState.Seen,
): Promise<boolean> => saveString(noticeKeyFor(accountId), state);

/** Forgets the flag when the account leaves the device. Never throws. */
export const removeTransactionNoteToSelfNoticeSeen = (accountId: string): Promise<void> =>
  remove(noticeKeyFor(accountId));
