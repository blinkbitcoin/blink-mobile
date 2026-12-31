import { createSelfCustodialTransactionNoteToSelfStore } from '@app/self-custodial/adapters/transaction-note-to-self';
import type { TransactionNoteToSelfStore } from '@app/types/transaction-note-to-self';
import { AccountType } from '@app/types/wallet';
import { useEffect, useMemo, useState } from 'react';

import { useAccountRegistry } from './use-account-registry';

const NO_NOTES_TO_SELF: ReadonlyMap<string, string> = new Map();

/**
 * Every note to self on the active account, by payment id, for a list of payments. Self-custodial
 * accounts keep them on this device; a custodial account has none until the backend saves them.
 * Follows the store, so a note to self saved on the details screen shows when the list is back.
 */
export const useTransactionNotesToSelf = (): ReadonlyMap<string, string> => {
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

  /** Notes to self already in memory, so they show with the list's first frame. */
  const cachedNotesToSelf = useMemo(() => store?.cachedAll() ?? NO_NOTES_TO_SELF, [store]);

  /** The notes to self last read, and the store they came from. */
  const [read, setRead] = useState<{
    store?: TransactionNoteToSelfStore;
    notesToSelf: ReadonlyMap<string, string>;
  }>(() => ({ store, notesToSelf: cachedNotesToSelf }));

  useEffect(() => {
    if (!store) return;
    let isCurrent = true;
    const load = () =>
      store.loadAll().then((loaded) => {
        if (isCurrent && loaded) setRead({ store, notesToSelf: loaded });
      });
    const unsubscribe = store.subscribe(() => {
      const cached = store.cachedAll();
      if (cached) setRead({ store, notesToSelf: cached });
      // Erased with the wallet: nothing is held for the account any more
      else load();
    });
    load();
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [store]);

  return read.store === store ? read.notesToSelf : cachedNotesToSelf;
};
