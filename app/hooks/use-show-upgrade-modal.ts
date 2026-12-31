import { useApolloClient } from '@apollo/client/react';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { setUpgradeModalLastShownAt } from '@app/graphql/client-only-query';
import {
  useDeviceSessionCountQuery,
  useUpgradeModalLastShownAtQuery,
} from '@app/graphql/generated';
import * as React from 'react';

interface UseAutoShowUpgradeModalReturn {
  canShowUpgradeModal: boolean;
  lastShownUpgradeModalAt: string | null;
  markShownUpgradeModal: () => void;
  resetUpgradeModal: () => void;
}

interface UseAutoShowUpgradeModalOptions {
  cooldownDays?: number;
  enabled?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads the clock when called; the memo below decides when that is, as before. */
const hasCooldownElapsed = (lastShownAt: string, cooldownDays: number): boolean => {
  const last = new Date(lastShownAt).getTime();
  return Date.now() - last >= cooldownDays * DAY_MS;
};

export const useAutoShowUpgradeModal = (
  options: UseAutoShowUpgradeModalOptions = {},
): UseAutoShowUpgradeModalReturn => {
  const { cooldownDays = 7, enabled = true } = options;
  const client = useApolloClient();

  const { upgradeModalShowAtSessionNumber } = useRemoteConfig();

  const { data } = useUpgradeModalLastShownAtQuery({
    fetchPolicy: 'cache-first',
    skip: !enabled,
  });

  const { data: sessionData } = useDeviceSessionCountQuery({
    skip: !enabled,
  });

  const lastShownAt = data?.upgradeModalLastShownAt ?? null;
  const sessions = sessionData?.deviceSessionCount ?? 0;

  const canShowUpgradeModal = React.useMemo(() => {
    if (!enabled || sessions < upgradeModalShowAtSessionNumber) return false;
    if (!lastShownAt) return true;

    return hasCooldownElapsed(lastShownAt, cooldownDays);
  }, [enabled, sessions, lastShownAt, cooldownDays, upgradeModalShowAtSessionNumber]);

  const markShownUpgradeModal = React.useCallback(() => {
    if (!enabled) return;

    setUpgradeModalLastShownAt(client, new Date().toISOString());
  }, [client, enabled]);

  const resetUpgradeModal = React.useCallback(() => {
    if (!enabled) return;

    setUpgradeModalLastShownAt(client, null);
  }, [client, enabled]);

  return {
    canShowUpgradeModal,
    lastShownUpgradeModalAt: lastShownAt,
    markShownUpgradeModal,
    resetUpgradeModal,
  };
};
