import { FakeDeviceWalletMode } from '@app/config/fake-device-wallet';

import type { CardProvisioningData } from '../types';
import type { MeaWalletSdk } from './meawallet-sdk';

/** Long enough to see the button's busy state, short enough for an E2E run. */
export const FAKE_WALLET_SHEET_MS = 1500;

/** What the real SDK raises when the user backs out of each wallet's sheet, so the
 *  stand-in goes through the same mapping in device-wallets.ts as the real one. */
const appleSheetDismissed = (): Error =>
  Object.assign(new Error('The user dismissed the Apple Pay sheet'), {
    code: '1',
    domain: 'PKAddPaymentPassErrorDomain',
  });
const googleSheetDismissed = (): Error =>
  Object.assign(new Error('The user backed out of the Google Pay sheet'), {
    code: 'OPERATION_CANCELLED_BY_USER',
  });
const walletFailed = (): Error =>
  Object.assign(new Error('Fake device wallet: the wallet refused the card'), {
    code: 'GOOGLE_PAY_ERROR',
  });

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** The wallet's sheet: open for a moment, then answering the way the mode says. */
const sheet = async (mode: FakeDeviceWalletMode, dismissed: () => Error): Promise<void> => {
  await wait(FAKE_WALLET_SHEET_MS);
  if (mode === FakeDeviceWalletMode.Cancels) throw dismissed();
  if (mode === FakeDeviceWalletMode.Fails) throw walletFailed();
};

/** A MeaWallet SDK whose wallets always have room for the card and answer the add the way
 *  `mode` says. Only for dev builds: see config/fake-device-wallet.ts. */
export const fakeMeaWalletSdk = (mode: FakeDeviceWalletMode): MeaWalletSdk => ({
  applePay: {
    canAddPaymentPass: async () => true,
    canAddPaymentPassWithPrimaryAccountNumberSuffix: async () => true,
    initializeOemTokenization: async () => ({ tokenizationReceipt: 'fake-receipt' }),
    showAddPaymentPassView: async () => {
      await sheet(mode, appleSheetDismissed);
      return 'ACTIVATED';
    },
  },
  googlePay: {
    isWalletAvailable: async () => true,
    checkWalletForCardSuffix: async () => [],
    push: async () => {
      await sheet(mode, googleSheetDismissed);
      return {};
    },
  },
  cardWithSecret: () => ({ type: 'FAKE' }),
});

/** What the backend would hand over for the card, made up: the stand-in reads none of it. */
export const fakeCardProvisioningData = async (cardId: string): Promise<CardProvisioningData> => ({
  processorCardId: `fake-processor-${cardId}`,
  cardSecret: `fake-secret-${cardId}`,
  displayName: 'Blink Card (fake wallet)',
  address: {
    name: 'Fake Cardholder',
    line1: '1 Test Street',
    line2: '',
    city: 'San Salvador',
    region: 'SS',
    postalCode: '1101',
    countryCode: 'SV',
    phoneNumber: '+50370000000',
  },
});
