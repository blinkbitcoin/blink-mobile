import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { AccountType } from '@app/types/wallet';
import { errorKind, logBreadcrumb } from '@app/utils/error-reporting';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { syncTransactionNotesToSelf } from '../notes-to-self-backup/sync';
import { isCloudSeedBackupCompleted, useBackupState } from '../providers/backup-state';
import { hasWalletSynced, onWalletSynced } from '../providers/wallet-synced';
import { onRecoveryBundleCloudSynced } from '../recovery-bundle/refresh';
import {
  onTransactionNoteToSelfSaved,
  readTransactionNotesToSelf,
} from '../storage/transaction-notes-to-self';

import { useSparkNetwork } from './use-spark-network';

/** Lets a run of edits settle into one upload. */
export const NOTES_SYNC_AFTER_SAVE_MS = 10_000;

/** Accounts whose once-per-start download has run this app session. */
const downloadedThisSession = new Set<string>();

export const resetNotesToSelfCloudSyncForTests = (): void => downloadedThisSession.clear();

/**
 * Keeps the active self-custodial account's notes to self backed up with its cloud seed
 * backup, while it has one:
 * - right away when nothing was synced on this install yet: a restore from the cloud, or a
 *   cloud backup that has just completed, merges with the cloud at once;
 * - once per app start, downloading even when nothing is owed so another phone's notes come
 *   in, but only after the wallet's first sync: the transactions come first;
 * - 10 s after the last save, when the app goes to the background, and after a bundle upload
 *   proves the cloud reachable again.
 * Silent: a failure leaves the sync owed for the next one.
 */
export const useNotesToSelfCloudSync = (): void => {
  const { activeAccount } = useAccountRegistry();
  const accountId = activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : null;
  const network = useSparkNetwork();
  const { backupState } = useBackupState();
  const isCloudBackedUp = isCloudSeedBackupCompleted(backupState);

  useEffect(() => {
    if (!accountId || !isCloudBackedUp) return undefined;
    const currentAccountId = accountId;
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const sync = async (force: boolean) => {
      const mnemonic = await KeyStoreWrapper.getMnemonicForAccount(currentAccountId);
      if (!mnemonic || !isCurrent) return;
      await syncTransactionNotesToSelf({
        accountId: currentAccountId,
        network,
        mnemonic,
        force,
      });
    };
    const run = (force = false) => {
      if (timer) clearTimeout(timer);
      timer = null;
      sync(force).catch((err) => {
        logBreadcrumb(`[notes-to-self] cloud sync failed (${errorKind(err)})`);
      });
    };
    const runIn = (delayMs: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => run(), delayMs);
    };
    const downloadOnce = () => {
      if (downloadedThisSession.has(currentAccountId)) return;
      downloadedThisSession.add(currentAccountId);
      run(true);
    };

    readTransactionNotesToSelf(currentAccountId)
      .then((notesToSelf) => {
        const isNeverSynced = notesToSelf && notesToSelf.cloudSyncedVersion === undefined;
        if (isCurrent && isNeverSynced) downloadOnce();
      })
      .catch((err) => {
        logBreadcrumb(`[notes-to-self] notes read failed (${errorKind(err)})`);
      });

    const stopWalletSynced = onWalletSynced((syncedAccountId) => {
      if (syncedAccountId === currentAccountId) downloadOnce();
    });
    if (hasWalletSynced(currentAccountId)) downloadOnce();

    const stopSaved = onTransactionNoteToSelfSaved((savedAccountId) => {
      if (savedAccountId === currentAccountId) runIn(NOTES_SYNC_AFTER_SAVE_MS);
    });
    const stopBundle = onRecoveryBundleCloudSynced((syncedAccountId) => {
      if (syncedAccountId === currentAccountId) run();
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') run();
    });

    return () => {
      isCurrent = false;
      if (timer) clearTimeout(timer);
      stopWalletSynced();
      stopSaved();
      stopBundle();
      appState.remove();
    };
  }, [accountId, network, isCloudBackedUp]);
};
