import { AccountType } from '@app/types/wallet';
import { reportError } from '@app/utils/error-logging';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { useAccountRegistry } from './use-account-registry';
import { useActiveWallet } from './use-active-wallet';

const DISMISSED_KEY_PREFIX = 'selfCustodialInfoBulletinDismissed';

const dismissedKeyFor = (accountId: string): string => `${DISMISSED_KEY_PREFIX}:${accountId}`;

/**
 * Records the bulletin as already seen for an account. A restore calls this before the
 * account becomes active: a user who restores a wallet knows what kind of account it is.
 * A failed write only means the bulletin shows once, so it is reported, never thrown.
 */
export const markSelfCustodialInfoBulletinDismissedFor = async (
  accountId: string,
): Promise<void> => {
  try {
    await AsyncStorage.setItem(dismissedKeyFor(accountId), 'true');
  } catch (err) {
    reportError('Self-custodial info bulletin dismiss write', err);
  }
};

type SelfCustodialInfoBulletinState = {
  shouldShow: boolean;
  dismiss: () => void;
};

type DismissalState = {
  accountId: string | null;
  isDismissed: boolean;
};

const INITIAL_DISMISSAL: DismissalState = { accountId: null, isDismissed: false };

/**
 * Controls the one-time "this is a non-custodial account" home bulletin shown to new and
 * migrated self-custodial accounts; a restore marks it seen up front. Persisted per account
 * so it shows once and stays dismissed after the user closes it or follows its link, the
 * same way the backup-completed state is tracked.
 * The dismissal is keyed to the account it was read for, so switching accounts never flashes
 * the previous one's state.
 */
export const useSelfCustodialInfoBulletinState = (): SelfCustodialInfoBulletinState => {
  const { isReady } = useActiveWallet();
  const { activeAccount } = useAccountRegistry();
  const [dismissal, setDismissal] = useState<DismissalState>(INITIAL_DISMISSAL);

  const activeSelfCustodialAccountId =
    activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : null;

  // Leaving self-custodial forgets the read dismissal, so returning to an account waits
  // for a fresh storage read instead of reusing the stale one.
  if (!activeSelfCustodialAccountId && dismissal !== INITIAL_DISMISSAL) {
    setDismissal(INITIAL_DISMISSAL);
  }

  useEffect(() => {
    if (!activeSelfCustodialAccountId) return;
    let isMounted = true;
    const accountId = activeSelfCustodialAccountId;
    AsyncStorage.getItem(dismissedKeyFor(accountId)).then((raw) => {
      if (isMounted) setDismissal({ accountId, isDismissed: raw === 'true' });
    });
    return () => {
      isMounted = false;
    };
  }, [activeSelfCustodialAccountId]);

  const dismiss = useCallback(() => {
    if (!activeSelfCustodialAccountId) return;
    setDismissal({ accountId: activeSelfCustodialAccountId, isDismissed: true });
    markSelfCustodialInfoBulletinDismissedFor(activeSelfCustodialAccountId);
  }, [activeSelfCustodialAccountId]);

  const shouldShow =
    Boolean(activeSelfCustodialAccountId) &&
    isReady &&
    dismissal.accountId === activeSelfCustodialAccountId &&
    !dismissal.isDismissed;

  return { shouldShow, dismiss };
};
