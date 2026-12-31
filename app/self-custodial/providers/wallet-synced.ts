type WalletSyncedListener = (accountId: string) => void;

const listeners = new Set<WalletSyncedListener>();

/** Accounts whose wallet has finished its first sync this app session. */
const syncedAccounts = new Set<string>();

/**
 * Told once per account and app session, when the wallet's first sync has landed and its
 * transactions have been refreshed. Background work that must not compete with the
 * transactions, such as the notes to self backup, waits for it.
 */
export const onWalletSynced = (listener: WalletSyncedListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const hasWalletSynced = (accountId: string): boolean => syncedAccounts.has(accountId);

/** Called after each sync's refresh; only the first one per account and session is told. */
export const emitWalletSynced = (accountId: string): void => {
  if (syncedAccounts.has(accountId)) return;
  syncedAccounts.add(accountId);
  for (const listener of listeners) listener(accountId);
};

export const resetWalletSyncedForTests = (): void => {
  syncedAccounts.clear();
  listeners.clear();
};
