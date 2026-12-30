import { getDevScenario } from '@app/config/dev-scenario';
import { shareCsvBase64 } from '@app/utils/share-csv';
import { useState } from 'react';

import { createBuildTransactionsCsvBase64 } from '../adapters/export-csv';
import { useSelfCustodialWallet } from '../providers/wallet';

/**
 * Wires the connected SDK into the self-custodial export adapter and tracks an
 * in-flight flag for the settings row spinner. Same contract as the custodial hook:
 * true on share, false on dismissal or empty history, rejects only on real errors.
 *
 * The loading flag covers CSV generation only: a share target app can hold the intent
 * open indefinitely (seen with Google Drive on an unsynced account), and that must not
 * pin the settings row in its spinner state. The returned promise still resolves with
 * the share outcome for callers that consume it.
 */
export const useExportSelfCustodialTransactionsCsv = () => {
  const { sdk } = useSelfCustodialWallet();
  const [loading, setLoading] = useState(false);

  const exportCsv = async (): Promise<boolean> => {
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (__DEV__ && getDevScenario() === 'settings:csv-error') {
      throw new Error('CSV export failed');
    }
    if (!sdk) throw new Error('Cannot export transactions: SDK is not connected');
    setLoading(true);
    let csvEncoded: string | null;
    try {
      csvEncoded = await createBuildTransactionsCsvBase64(sdk)();
    } finally {
      setLoading(false);
    }
    if (csvEncoded === null) return false;
    return shareCsvBase64(csvEncoded);
  };

  return { exportCsv, loading };
};
