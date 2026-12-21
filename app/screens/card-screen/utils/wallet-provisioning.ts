import { getDevScenario } from '@app/config/dev-scenario';
import { FakeDeviceWalletMode, getFakeDeviceWalletMode } from '@app/config/fake-device-wallet';
import { recordAppError, toError } from '@app/utils/error-reporting';

import { type CardProvisioningData, WalletAddResult, type WalletCard } from '../types';
import { fetchCardProvisioningData } from './card-provisioning-data';
import { deviceWalletFor } from './device-wallets';
import { fakeCardProvisioningData, fakeMeaWalletSdk } from './fake-meawallet-sdk';
import { getMeaWalletSdk, type MeaWalletSdk } from './meawallet-sdk';

type FetchProvisioningData = (cardId: string) => Promise<CardProvisioningData>;

/** The SDK and the backend's provisioning data, or the developer's stand-in for both while
 *  its switch is on (dev builds only, config/fake-device-wallet.ts), so the add-to-wallet
 *  screens can be tried without MeaWallet access, a signed build or the backend. */
const walletBackends = async (): Promise<{
  sdk: MeaWalletSdk | null;
  fetchData: FetchProvisioningData | null;
}> => {
  const fakeMode =
    __DEV__ && getDevScenario() === 'card:mobile-wallet'
      ? FakeDeviceWalletMode.Adds
      : getFakeDeviceWalletMode();
  if (fakeMode !== FakeDeviceWalletMode.Off) {
    return { sdk: fakeMeaWalletSdk(fakeMode), fetchData: fakeCardProvisioningData };
  }
  if (!fetchCardProvisioningData) return { sdk: null, fetchData: null };
  return { sdk: await getMeaWalletSdk(), fetchData: fetchCardProvisioningData };
};

/**
 * Boundary with the device wallet (Apple Pay on iOS, Google Pay on Android), backed by
 * the MeaWallet SDK. The card is offered only when the build carries the SDK, the backend
 * can hand over what the wallet needs, and the wallet on this device can take this card.
 */
export const canAddCardToWallet = async (card: WalletCard): Promise<boolean> => {
  const { sdk, fetchData } = await walletBackends();
  if (!fetchData) return false;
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

const provisionCard = async (card: WalletCard): Promise<WalletAddResult> => {
  const { sdk, fetchData } = await walletBackends();
  if (!fetchData) {
    throw new Error('The backend does not provide card provisioning data yet');
  }
  if (!sdk) throw new Error('This build carries no device wallet SDK');
  const data = await fetchData(card.cardId);
  return deviceWalletFor(sdk).add(card, data);
};

export const addCardToWallet = (card: WalletCard): Promise<WalletAddResult> => {
  if (pendingAdd?.cardId === card.cardId) return pendingAdd.result;
  if (pendingAdd) return Promise.resolve(WalletAddResult.Busy);

  /** Reported here, once per add, since every screen that joined it gets the same
   *  failure. */
  const result = provisionCard(card)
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
