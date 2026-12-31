import { getDevScenario } from '@app/config/dev-scenario';
import { FakeDeviceWalletMode, getFakeDeviceWalletMode } from '@app/config/fake-device-wallet';
import { recordAppError, toError } from '@app/utils/error-reporting';

import {
  type DeviceWallet,
  type FetchCardProvisioningData,
  type IsAskerInFront,
  WalletAddResult,
  type WalletCard,
  WalletEligibility,
} from '../types';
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

/** Records with blink-card that the wallet holds the card; throws when it is not
 *  recorded. */
export type ConfirmWalletAdd = (cardId: string) => Promise<void>;

/** What a wallet add asks of the app: blink-card's wallet data for the card, its record
 *  of the add, whether the screen that asked is still in front, and word that the wallet
 *  holds the card and its record is out. */
type WalletAddCallbacks = {
  fetchData: FetchCardProvisioningData;
  confirm: ConfirmWalletAdd;
  isAskerInFront: IsAskerInFront;
  onRecording: () => void;
};

/** A wallet that cannot be asked is reported here, for every screen and watch that then
 *  reads its failure as a check to try again. A watch asks every few seconds, so a
 *  wallet that keeps failing is reported once. */
const askWallet = async (wallet: DeviceWallet, card: WalletCard): Promise<WalletEligibility> => {
  try {
    return await wallet.eligibility(card);
  } catch (err) {
    recordAppError(toError(err), { dedupKey: 'card-wallet-check-failed' });
    throw err;
  }
};

/**
 * Boundary with the device wallet (Apple Pay on iOS, Google Pay on Android), backed by
 * the MeaWallet SDK. A build without the SDK has no wallet to offer.
 */
export const checkWalletEligibility = async (card: WalletCard): Promise<WalletEligibility> => {
  const sdk = await walletSdk();
  if (!sdk) return WalletEligibility.Unavailable;
  return askWallet(deviceWalletFor(sdk), card);
};

type PendingWork = {
  cardId: string;
  result: Promise<WalletAddResult>;
  askers: IsAskerInFront[];
};

/** The device shows one wallet sheet at a time, whichever screen asks for it: work for
 *  the card already in hand joins it, so every screen that asked shares one add and one
 *  record, and work for another card is turned away as busy. */
let pendingWork: PendingWork | undefined;

const joinOrStart = (
  cardId: string,
  isAskerInFront: IsAskerInFront,
  work: (isAnyAskerInFront: IsAskerInFront) => Promise<WalletAddResult>,
): Promise<WalletAddResult> => {
  if (pendingWork?.cardId === cardId) {
    pendingWork.askers.push(isAskerInFront);
    return pendingWork.result;
  }
  if (pendingWork) return Promise.resolve(WalletAddResult.Busy);

  const askers = [isAskerInFront];
  const isAnyAskerInFront = () => askers.some((isInFront) => isInFront());
  /** Reported here, once, since every screen that joined it gets the same failure. */
  const result = work(isAnyAskerInFront)
    .catch((err) => {
      recordAppError(toError(err));
      throw err;
    })
    .finally(() => {
      pendingWork = undefined;
    });
  pendingWork = { cardId, result, askers };
  return result;
};

/** The wallet holds the card whatever blink-card answers, so a failed record leaves the
 *  add unconfirmed rather than failed: only the record is tried again. */
const recordCardInWallet = async (
  cardId: string,
  confirm: ConfirmWalletAdd,
): Promise<WalletAddResult> => {
  try {
    await confirm(cardId);
    return WalletAddResult.Added;
  } catch (err) {
    recordAppError(toError(err));
    return WalletAddResult.Unconfirmed;
  }
};

/** After a sheet that closed or failed, a token Google is still provisioning, or a wallet
 *  that cannot say, may hold a token the sheet left. */
const ANSWERS_LEAVING_A_TOKEN: readonly WalletEligibility[] = [
  WalletEligibility.Pending,
  WalletEligibility.Error,
];

/** A sheet that closes or fails without the card can leave a token behind, one Google
 *  is still provisioning, so the wallet is asked once more, inside the add every screen
 *  shares, and they all get the one answer. A card that landed anyway
 *  is recorded, a token that may still come is watched, and with nothing left behind
 *  there is no answer. */
const settleClosedSheet = async (
  card: WalletCard,
  wallet: DeviceWallet,
  record: () => Promise<WalletAddResult>,
): Promise<WalletAddResult | undefined> => {
  const answer = await askWallet(wallet, card).catch(() => WalletEligibility.Error);
  if (answer === WalletEligibility.AlreadyHeld) return record();
  const isTokenLeftBehind = ANSWERS_LEAVING_A_TOKEN.includes(answer);
  if (isTokenLeftBehind) return WalletAddResult.Pending;
  return undefined;
};

const provisionCard = async (
  card: WalletCard,
  { fetchData, confirm, isAskerInFront, onRecording }: WalletAddCallbacks,
): Promise<WalletAddResult> => {
  const sdk = await walletSdk();
  if (!sdk) throw new Error('This build carries no device wallet SDK');
  const data = await provisioningDataSource(fetchData)(card.cardId);
  const wallet = deviceWalletFor(sdk);
  /** The wallet holds the card, so only blink-card's record of it is left. */
  const record = (): Promise<WalletAddResult> => {
    onRecording();
    return recordCardInWallet(card.cardId, confirm);
  };
  /** The wallet's sheet for the card, and what it ends in: the card recorded, or what a
   *  sheet the member closed left behind. A stale add opened no sheet, so it records
   *  nothing either. */
  const addThroughSheet = async (): Promise<WalletAddResult> => {
    const result = await wallet.add(card, data, isAskerInFront);
    if (result === WalletAddResult.Added) return record();
    if (result !== WalletAddResult.Cancelled) return result;
    const leftBehind = await settleClosedSheet(card, wallet, record);
    return leftBehind ?? WalletAddResult.Cancelled;
  };
  /** Only the wallet's own step fails here, since a record and a second look never throw.
   *  Its failure goes on to the screens only when it left nothing behind; otherwise it is
   *  reported here and the card is recorded or watched. */
  try {
    return await addThroughSheet();
  } catch (err) {
    const leftBehind = await settleClosedSheet(card, wallet, record);
    if (!leftBehind) throw err;
    recordAppError(toError(err));
    return leftBehind;
  }
};

/** Pushes the card to the wallet, then records it with blink-card. The wallet sheet only
 *  opens while a screen that asked for it is still in front with the card. */
export const addCardToWallet = (
  card: WalletCard,
  { isAskerInFront, ...callbacks }: WalletAddCallbacks,
): Promise<WalletAddResult> =>
  joinOrStart(card.cardId, isAskerInFront, (isAnyAskerInFront) =>
    provisionCard(card, { ...callbacks, isAskerInFront: isAnyAskerInFront }),
  );

/** A record asks for no wallet sheet, so one that joins an add never keeps it coming. */
const asksForNoSheet: IsAskerInFront = () => false;

/** Records a card the wallet already holds, without pushing it to the wallet again. */
export const confirmCardInWallet = (
  card: WalletCard,
  confirm: ConfirmWalletAdd,
): Promise<WalletAddResult> =>
  joinOrStart(card.cardId, asksForNoSheet, () => recordCardInWallet(card.cardId, confirm));
