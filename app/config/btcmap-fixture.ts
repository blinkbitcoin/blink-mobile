import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only switch that asks a stand-in beside the local backend for the map's places
 * instead of live btcmap.org (`app/btcmap/endpoints.ts`), so map E2E stories can run offline
 * and repeatably: a test run plays BTC Map there, with places around El Zonte. The app holds
 * no places itself. Hard-gated to `__DEV__`: release builds always read `Off`.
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

const getBtcMapFixtureMode = (): BtcMapFixtureMode =>
  __DEV__ ? store.get() : BtcMapFixtureMode.Off;

export const isBtcMapFixtureActive = (): boolean => getBtcMapFixtureMode() === BtcMapFixtureMode.On;

export const setBtcMapFixtureMode = (mode: BtcMapFixtureMode): void => {
  if (!__DEV__) return;
  store.set(mode);
};

export const useBtcMapFixtureMode = (): BtcMapFixtureMode =>
  useExternalStore(store, getBtcMapFixtureMode);
