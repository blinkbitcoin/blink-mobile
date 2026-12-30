import { useDevScenario } from '@app/config/dev-scenario';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import { AccountType } from '@app/types/wallet';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { toastShow } from '@app/utils/toast';
import { useEffect, useRef } from 'react';

import { mismatchedNetworkLabel } from '../config';

import { useSparkNetwork } from './use-spark-network';

/**
 * A self-custodial account is bound to the network it was created on, so it
 * cannot connect while the environment runs a different network. This surfaces
 * a toast naming the network to switch back to, instead of leaving the user on
 * a silently stuck wallet. It fires once per activation of a mismatched account
 * (deduped while that account stays active) and re-warns if the account is
 * deselected and reselected.
 */
export const useSelfCustodialNetworkMismatchToast = (isFocused = true): void => {
  const { LL } = useI18nContext();
  const { activeAccount } = useAccountRegistry();
  const network = useSparkNetwork();
  const devScenario = useDevScenario();
  const notifiedKeyRef = useRef<string | null>(null);

  const accountId = activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : null;

  useEffect(() => {
    if (!accountId) {
      notifiedKeyRef.current = null;
      return undefined;
    }
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (__DEV__ && devScenario === 'home:network-mismatch' && !isFocused) {
      return undefined;
    }

    let cancelled = false;

    const notifyOnMismatch = async () => {
      const storedNetwork = await KeyStoreWrapper.getMnemonicNetworkForAccount(accountId);
      if (cancelled) return;
      let walletNetwork = mismatchedNetworkLabel(storedNetwork, network);
      /* istanbul ignore next -- __DEV__ E2E scenario hook */
      if (__DEV__ && devScenario === 'home:network-mismatch') {
        walletNetwork = 'mainnet';
      }
      if (!walletNetwork) {
        notifiedKeyRef.current = null;
        return;
      }
      const notifiedKey = `${accountId}:${walletNetwork}`;
      if (notifiedKeyRef.current === notifiedKey) return;
      notifiedKeyRef.current = notifiedKey;
      /* istanbul ignore next -- __DEV__ E2E scenario hook */
      const devToastOptions =
        __DEV__ && devScenario === 'home:network-mismatch' ? { visibilityTime: 10_000 } : {};
      toastShow({
        type: 'error',
        message: LL.SelfCustodialNetworkMismatch.toast({ network: walletNetwork }),
        LL,
        ...devToastOptions,
      });
    };

    notifyOnMismatch();

    return () => {
      cancelled = true;
    };
  }, [accountId, network, devScenario, isFocused, LL]);
};
