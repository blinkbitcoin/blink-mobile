import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { hasWalletSynced, onWalletSynced } from '@app/self-custodial/providers/wallet-synced';
import { ActiveWalletStatus } from '@app/types/wallet';
import { useCallback, useSyncExternalStore } from 'react';

/** A wallet that can't reach the network won't sync, so it stops waiting. */
const STOPPED_STATUSES: readonly ActiveWalletStatus[] = [
  ActiveWalletStatus.Offline,
  ActiveWalletStatus.Error,
];

/**
 * Whether the self-custodial wallet's history is still on its way: its first sync this
 * session hasn't landed yet. After a reinstall or a restore the SDK starts from empty
 * storage, so until then an empty list means "not loaded yet", not "no payments".
 */
export const useSelfCustodialHistorySyncing = (): boolean => {
  const { connectedAccountId, status } = useSelfCustodialWallet();

  const subscribe = useCallback((onChange: () => void) => onWalletSynced(onChange), []);
  const synced = useSyncExternalStore(subscribe, () =>
    connectedAccountId ? hasWalletSynced(connectedAccountId) : false,
  );

  return !synced && !STOPPED_STATUSES.includes(status);
};
