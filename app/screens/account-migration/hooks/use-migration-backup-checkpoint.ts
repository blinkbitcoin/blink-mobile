import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useEffect } from 'react';

import type { MigrationCheckpoint } from '../utils/migration-checkpoint-storage';

import { useMigrationCheckpointState } from './use-migration-checkpoint-state';

/** Mid-migration the active account is still custodial; onboarding and re-backups run self-custodial. */
export const useMigrationBackupCheckpoint = (step: MigrationCheckpoint) => {
  const { isSelfCustodial } = useActiveWallet();
  const { hasResumableCheckpoint, loading, saveCheckpoint } = useMigrationCheckpointState();

  useEffect(() => {
    const isMigrationBackup = !isSelfCustodial && hasResumableCheckpoint;
    if (loading || !isMigrationBackup) return;
    saveCheckpoint(step);
  }, [loading, isSelfCustodial, hasResumableCheckpoint, saveCheckpoint, step]);
};
