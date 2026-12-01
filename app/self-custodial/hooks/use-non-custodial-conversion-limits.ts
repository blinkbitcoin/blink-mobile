import type { ConversionLimits, ConvertDirection } from '@app/types/payment';
import { useEffect, useState } from 'react';

import { fetchConversionLimits } from '../bridge';
import { useSelfCustodialWallet } from '../providers/wallet';

type Result = {
  limits: ConversionLimits | null;
  loading: boolean;
  error: Error | null;
};

export const useNonCustodialConversionLimits = (
  direction: ConvertDirection | undefined,
): Result => {
  const { sdk } = useSelfCustodialWallet();
  const [limits, setLimits] = useState<ConversionLimits | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!sdk || !direction) {
      // oxlint-disable-next-line react/set-state-in-effect -- the reset and the loading/error flips below must land after commit; moving them into render changes the hook's first-render output (loading false -> true), which use-send-dust-warning reads
      setLimits(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchConversionLimits(sdk, direction)
      .then((result) => {
        if (!cancelled) setLimits(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setLimits(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sdk, direction]);

  return { limits, loading, error };
};
