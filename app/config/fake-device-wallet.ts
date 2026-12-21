import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * A developer-only stand-in for the device wallet (Apple Pay, Google Pay) and the MeaWallet
 * SDK behind it, so the add-to-wallet screens can be tried and E2E-tested without
 * MeaWallet's registry access, its configuration, a signed build or a card secret from the
 * backend. The stand-in answers the way the developer picks: the card is added, the user
 * backs out of the wallet's sheet, or the wallet fails.
 *
 * Hard-gated to `__DEV__`, so a release build always talks to the real SDK (or offers no
 * wallet at all). Held in memory alone: a relaunch starts with it off.
 */
export const FakeDeviceWalletMode = {
  Off: 'off',
  /** The wallet takes the card. */
  Adds: 'adds',
  /** The user backs out of the wallet's sheet. */
  Cancels: 'cancels',
  /** The wallet fails, as with no connection or a refused card. */
  Fails: 'fails',
} as const;

export type FakeDeviceWalletMode = (typeof FakeDeviceWalletMode)[keyof typeof FakeDeviceWalletMode];

export const FAKE_DEVICE_WALLET_MODES: readonly FakeDeviceWalletMode[] =
  Object.values(FakeDeviceWalletMode);

const isFakeAvailable = (): boolean => __DEV__;

const store = createExternalStore<FakeDeviceWalletMode>(FakeDeviceWalletMode.Off);

const getSnapshot = (): FakeDeviceWalletMode =>
  isFakeAvailable() ? store.get() : FakeDeviceWalletMode.Off;

export const setFakeDeviceWalletMode = (mode: FakeDeviceWalletMode): void => {
  if (!isFakeAvailable()) return;
  store.set(mode);
};

/** Synchronous read for the wallet boundary, which sits in no component. */
export const getFakeDeviceWalletMode = (): FakeDeviceWalletMode => getSnapshot();

export const useFakeDeviceWalletMode = (): FakeDeviceWalletMode =>
  useExternalStore(store, getSnapshot);

/** Test seam: back to off. */
export const resetFakeDeviceWalletModeForTests = store.reset;
