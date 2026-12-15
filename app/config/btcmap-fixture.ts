import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only switch that serves deterministic local BTC Map places around El Zonte
 * instead of hitting live btcmap.org, so map E2E stories can run offline and repeatably.
 * Hard-gated to `__DEV__`: release builds always read `Off`.
 */
export const BtcMapFixtureMode = {
  Off: 'off',
  On: 'on',
} as const;

export type BtcMapFixtureMode = (typeof BtcMapFixtureMode)[keyof typeof BtcMapFixtureMode];

export const BTCMAP_FIXTURE_MODES: readonly BtcMapFixtureMode[] = [
  BtcMapFixtureMode.Off,
  BtcMapFixtureMode.On,
];

const store = createExternalStore<BtcMapFixtureMode>(BtcMapFixtureMode.Off);

export const getBtcMapFixtureMode = (): BtcMapFixtureMode =>
  __DEV__ ? store.get() : BtcMapFixtureMode.Off;

export const isBtcMapFixtureActive = (): boolean => getBtcMapFixtureMode() === BtcMapFixtureMode.On;

export const setBtcMapFixtureMode = (mode: BtcMapFixtureMode): void => {
  if (!__DEV__) return;
  store.set(mode);
};

export const useBtcMapFixtureMode = (): BtcMapFixtureMode =>
  useExternalStore(store, getBtcMapFixtureMode);
