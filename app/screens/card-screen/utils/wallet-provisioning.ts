import { getDevScenario } from '@app/config/dev-scenario';
import { FakeDeviceWalletMode, getFakeDeviceWalletMode } from '@app/config/fake-device-wallet';
import { recordAppError, toError } from '@app/utils/error-reporting';

import { type FetchCardProvisioningData, WalletAddResult, type WalletCard } from '../types';
import { deviceWalletFor } from './device-wallets';
import { fakeCardProvisioningData, fakeMeaWalletSdk } from './fake-meawallet-sdk';
import { getMeaWalletSdk, type MeaWalletSdk } from './meawallet-sdk';

/** The developer's stand-in for the wallet and blink-card's provisioning data while its
 *  switch is on (dev builds only, config/fake-device-wallet.ts), so the add-to-wallet
 *  screens can be tried without MeaWallet access, a signed build or the backend. */
const fakeWalletMode = (): FakeDeviceWalletMode =>
  __DEV__ && getDevScenario() === 'card:mobile-wallet'
    ? FakeDeviceWalletMode.Adds
    : getFakeDeviceWalletMode();

const walletSdk = async (): Promise<MeaWalletSdk | null> => {
  const fakeMode = fakeWalletMode();
  if (fakeMode !== FakeDeviceWalletMode.Off) return fakeMeaWalletSdk(fakeMode);
  return getMeaWalletSdk();
};

/** The provisioning data the caller reads from blink-card, or the stand-in's. */
const provisioningDataSource = (fetchData: FetchCardProvisioningData): FetchCardProvisioningData =>
  fakeWalletMode() === FakeDeviceWalletMode.Off ? fetchData : fakeCardProvisioningData;

/**
 * Boundary with the device wallet (Apple Pay on iOS, Google Pay on Android), backed by
 * the MeaWallet SDK. The card is offered only when the build carries the SDK and the
 * wallet on this device can take this card.
 */
export const canAddCardToWallet = async (card: WalletCard): Promise<boolean> => {
  const sdk = await walletSdk();
  if (!sdk) return false;
  return deviceWalletFor(sdk).canAdd(card);
};

type PendingAdd = {
  cardId: string;
  result: Promise<WalletAddResult>;
};

/** The device shows one wallet sheet at a time, whichever screen asks for it: an add for
 *  the card already being added joins that one, and an add for another card is turned
 *  away as busy. */
let pendingAdd: PendingAdd | undefined;

const provisionCard = async (
  card: WalletCard,
  fetchData: FetchCardProvisioningData,
): Promise<WalletAddResult> => {
  const sdk = await walletSdk();
  if (!sdk) throw new Error('This build carries no device wallet SDK');
  const data = await provisioningDataSource(fetchData)(card.cardId);
  return deviceWalletFor(sdk).add(card, data);
};

export const addCardToWallet = (
  card: WalletCard,
  fetchData: FetchCardProvisioningData,
): Promise<WalletAddResult> => {
  if (pendingAdd?.cardId === card.cardId) return pendingAdd.result;
  if (pendingAdd) return Promise.resolve(WalletAddResult.Busy);

  /** Reported here, once per add, since every screen that joined it gets the same
   *  failure. */
  const result = provisionCard(card, fetchData)
    .catch((err) => {
      recordAppError(toError(err));
      throw err;
    })
    .finally(() => {
      pendingAdd = undefined;
    });
  pendingAdd = { cardId: card.cardId, result };
  return result;
};
