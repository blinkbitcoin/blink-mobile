import { createSelfCustodialTransactionNoteToSelfStore } from '@app/self-custodial/adapters/transaction-note-to-self';
import {
  isCloudSeedBackupCompleted,
  useBackupState,
} from '@app/self-custodial/providers/backup-state';
import {
  markTransactionNoteToSelfNotice,
  NoteToSelfNoticeState,
  readTransactionNoteToSelfNotice,
} from '@app/self-custodial/storage/transaction-note-to-self-notice';
import {
  NoteToSelfNotice,
  type TransactionNoteToSelfStore,
} from '@app/types/transaction-note-to-self';
import { AccountType } from '@app/types/wallet';
import { sanitizeTransactionNoteToSelf } from '@app/utils/transaction-note-to-self';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';

import { useAccountRegistry } from './use-account-registry';

/** Accounts whose "on this phone" popup has shown this app session: once a session is enough. */
const shownThisSession = new Set<string>();

export const resetNoteToSelfNoticeSessionForTests = (): void => shownThisSession.clear();

export type TransactionNoteToSelfState = {
  noteToSelf: string;
  setNoteToSelf: (noteToSelf: string) => void;
  /** Stores the note to self as it stands, cleaned. Safe to call often: an unchanged one is skipped. */
  save: () => void;
  /** For the field's focus: on a self-custodial account it may open the popup. */
  onFocus: () => void;
  /** The popup open now, if any. */
  notice: NoteToSelfNotice | null;
  /** Close, Okay or the corner X. */
  dismissNotice: () => void;
  /** "Turn on backup": records the tap; the caller opens the cloud backup screen. */
  turnOnBackup: () => void;
};

/**
 * The note to self on one payment. Self-custodial accounts keep it on this device;
 * a custodial note to self is only held while the screen is open, until the backend saves it.
 */
export const useTransactionNoteToSelf = (txId: string): TransactionNoteToSelfState => {
  const { activeAccount } = useAccountRegistry();
  const accountId = activeAccount?.id;
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial;

  const store = useMemo<TransactionNoteToSelfStore | undefined>(
    () =>
      isSelfCustodial && accountId
        ? createSelfCustodialTransactionNoteToSelfStore(accountId)
        : undefined,
    [isSelfCustodial, accountId],
  );

  /** Read once, for the first frame: a note to self already in memory shows with the screen. */
  const [initialNoteToSelf] = useState(() => store?.cached(txId));
  const [noteToSelf, setNoteToSelfState] = useState(initialNoteToSelf ?? '');
  const noteToSelfRef = useRef(initialNoteToSelf ?? '');
  /** The note to self the store holds: undefined until it is known, so nothing is saved blind;
   *  null after a failed write, so the next save tries again. */
  const storedRef = useRef<string | null | undefined>(initialNoteToSelf);
  const hasTypedRef = useRef(false);

  useEffect(() => {
    storedRef.current = undefined;
    hasTypedRef.current = false;
    if (!store) return;
    const cached = store.cached(txId);
    if (cached !== undefined) {
      storedRef.current = cached;
      noteToSelfRef.current = cached;
      // oxlint-disable-next-line react/set-state-in-effect -- the note comes from the store, an external source; a cached one is read synchronously so the first frame for a new transaction already shows it
      setNoteToSelfState(cached);
      return;
    }
    let isCurrent = true;
    store.load(txId).then((loaded) => {
      if (!isCurrent || loaded === undefined) return;
      storedRef.current = loaded;
      // A note to self typed while the store was still loading wins over the stored one.
      if (hasTypedRef.current) return;
      noteToSelfRef.current = loaded;
      setNoteToSelfState(loaded);
    });
    return () => {
      isCurrent = false;
    };
  }, [store, txId]);

  const setNoteToSelf = useCallback((next: string) => {
    hasTypedRef.current = true;
    noteToSelfRef.current = next;
    setNoteToSelfState(next);
  }, []);

  /** Stores the cleaned note to self; `showCleaned` also puts the cleaned text in the field. */
  const persist = useCallback(
    (showCleaned: boolean) => {
      if (!store || storedRef.current === undefined) return;
      const cleaned = sanitizeTransactionNoteToSelf(noteToSelfRef.current);
      if (showCleaned && cleaned !== noteToSelfRef.current) {
        noteToSelfRef.current = cleaned;
        setNoteToSelfState(cleaned);
      }
      if (cleaned === storedRef.current) return;
      storedRef.current = cleaned;
      store.save(txId, cleaned).then((stored) => {
        // Not stored: let the next save try again.
        if (!stored && storedRef.current === cleaned) storedRef.current = null;
      });
    },
    [store, txId],
  );

  const save = useCallback(() => persist(true), [persist]);

  const { backupState } = useBackupState();
  const isCloudBackedUp = isCloudSeedBackupCompleted(backupState);

  /** The account's recorded popup state: unknown until read. */
  const noticeStateRef = useRef<NoteToSelfNoticeState | undefined>(undefined);
  const [notice, setNotice] = useState<NoteToSelfNotice | null>(null);

  useEffect(() => {
    noticeStateRef.current = undefined;
    if (!isSelfCustodial || !accountId) return;
    let isCurrent = true;
    readTransactionNoteToSelfNotice(accountId).then((state) => {
      if (isCurrent) noticeStateRef.current = state;
    });
    return () => {
      isCurrent = false;
    };
  }, [isSelfCustodial, accountId]);

  /**
   * With a cloud backup: "backed up", once, and never after "Turn on backup" led to it.
   * Without one: "on this phone", once each app session, until a cloud backup is on;
   * "Turn on backup" cancelled or failed counts as closing it.
   */
  const onFocus = useCallback(() => {
    const state = noticeStateRef.current;
    if (!isSelfCustodial || !accountId || state === undefined) return;
    if (isCloudBackedUp) {
      if (state !== NoteToSelfNoticeState.Unseen) return;
      // Recorded as soon as it shows: closing the app over it must not bring it back.
      noticeStateRef.current = NoteToSelfNoticeState.Seen;
      markTransactionNoteToSelfNotice(accountId, NoteToSelfNoticeState.Seen);
    } else {
      if (shownThisSession.has(accountId)) return;
      shownThisSession.add(accountId);
    }
    // Over a rising keyboard the popup has no room left for its title and text.
    Keyboard.dismiss();
    setNotice(isCloudBackedUp ? NoteToSelfNotice.BackedUp : NoteToSelfNotice.OnThisPhone);
  }, [isSelfCustodial, accountId, isCloudBackedUp]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const turnOnBackup = useCallback(() => {
    if (!accountId) return;
    noticeStateRef.current = NoteToSelfNoticeState.TurnOnBackup;
    markTransactionNoteToSelfNotice(accountId, NoteToSelfNoticeState.TurnOnBackup);
  }, [accountId]);

  // Leaving the screen or the app while typing never fires a blur: keep what was typed. The
  // field is left as typed, since the user may come back to it mid-word. Inactive counts too:
  // iOS can kill the app from the app switcher without ever sending it to the background.
  const persistOnLeave = useEffectEvent(() => persist(false));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') persistOnLeave();
    });
    return () => {
      subscription.remove();
      persistOnLeave();
    };
  }, []);

  return {
    noteToSelf,
    setNoteToSelf,
    save,
    onFocus,
    notice,
    dismissNotice,
    turnOnBackup,
  };
};
