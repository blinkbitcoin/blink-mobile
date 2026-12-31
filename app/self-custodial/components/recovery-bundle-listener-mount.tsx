import type React from 'react';

import { useNotesToSelfCloudSync } from '../hooks/use-notes-to-self-cloud-sync';
import { useRecoveryBundleRefresh } from '../hooks/use-recovery-bundle-refresh';

/**
 * Root-level host for the recovery-bundle refresh listener so the
 * unilateral-exit bundle stays fresh for the whole session, independent of
 * the active screen. The notes to self backup rides along: it follows the same
 * cloud seed backup.
 */
export const RecoveryBundleListenerMount: React.FC = () => {
  useRecoveryBundleRefresh();
  useNotesToSelfCloudSync();
  return null;
};
