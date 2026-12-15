import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only override for the non-custodial wallet's Lightning address so Receive
 * paycode E2E stories can run on Breez regtest without an external LNURL domain.
 * Hard-gated to `__DEV__`: release builds always read `null`.
 */
const store = createExternalStore<string | null>(null);

export const getNonCustodialLightningAddressOverride = (): string | null =>
  __DEV__ ? store.get() : null;

export const setNonCustodialLightningAddressOverride = (address: string | null): void => {
  if (!__DEV__) return;
  store.set(address);
};

export const useNonCustodialLightningAddressOverride = (): string | null =>
  useExternalStore(store, getNonCustodialLightningAddressOverride);
