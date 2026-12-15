import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only switch that overrides `useRegionCheck` with a comprehensively sanctioned
 * verdict (`CU`, `restricted: true`, `custodialCreationAllowed: false`) so sanctions E2E
 * stories can run deterministically without a VPN. Hard-gated to `__DEV__`: release builds
 * always read `Off`.
 */
export const SanctionedRegionMode = {
  Off: 'off',
  On: 'on',
} as const;

export type SanctionedRegionMode = (typeof SanctionedRegionMode)[keyof typeof SanctionedRegionMode];

export const SANCTIONED_REGION_MODES: readonly SanctionedRegionMode[] = [
  SanctionedRegionMode.Off,
  SanctionedRegionMode.On,
];

const store = createExternalStore<SanctionedRegionMode>(SanctionedRegionMode.Off);

export const getSanctionedRegionMode = (): SanctionedRegionMode =>
  __DEV__ ? store.get() : SanctionedRegionMode.Off;

export const isSanctionedRegionActive = (): boolean =>
  getSanctionedRegionMode() === SanctionedRegionMode.On;

export const setSanctionedRegionMode = (mode: SanctionedRegionMode): void => {
  if (!__DEV__) return;
  store.set(mode);
};

export const useSanctionedRegionMode = (): SanctionedRegionMode =>
  useExternalStore(store, getSanctionedRegionMode);
