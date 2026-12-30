import { useEffect, useState } from 'react';

import { getLightningAddress, getWalletInfo } from '../bridge';
import { useSelfCustodialWallet } from '../providers/wallet';

type AccountInfo = {
  identityPubkey: string;
  lightningAddress: string | null;
  loading: boolean;
  error: Error | null;
};

const initialInfo: AccountInfo = {
  identityPubkey: '',
  lightningAddress: null,
  loading: true,
  error: null,
};

/** Marks that no sdk has been synced yet, so the first render resets like an sdk change. */
const NOT_SYNCED = Symbol('not-synced');

export const useSelfCustodialAccountInfo = (): AccountInfo => {
  const { sdk } = useSelfCustodialWallet();
  const [info, setInfo] = useState<AccountInfo>(initialInfo);
  const [syncedSdk, setSyncedSdk] = useState<typeof sdk | typeof NOT_SYNCED>(NOT_SYNCED);

  if (syncedSdk !== sdk) {
    setSyncedSdk(sdk);
    if (sdk) {
      setInfo((prev) => ({ ...prev, loading: true, error: null }));
    } else {
      setInfo({
        identityPubkey: '',
        lightningAddress: null,
        loading: false,
        error: new Error('Self-custodial wallet unavailable'),
      });
    }
  }

  useEffect(() => {
    if (!sdk) return;

    let mounted = true;
    const load = async () => {
      try {
        const [walletInfo, lnAddressInfo] = await Promise.all([
          getWalletInfo(sdk),
          getLightningAddress(sdk).catch(() => undefined),
        ]);
        if (!mounted) return;
        setInfo({
          identityPubkey: walletInfo.identityPubkey,
          lightningAddress: lnAddressInfo?.lightningAddress ?? null,
          loading: false,
          error: null,
        });
      } catch (err) {
        if (!mounted) return;
        setInfo({
          identityPubkey: '',
          lightningAddress: null,
          loading: false,
          error: err instanceof Error ? err : new Error(String(err)),
        });
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [sdk]);

  return info;
};
