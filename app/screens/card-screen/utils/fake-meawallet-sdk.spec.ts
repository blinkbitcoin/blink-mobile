import { FakeDeviceWalletMode } from '@app/config/fake-device-wallet';
import { WalletAddResult, WalletEligibility } from '@app/screens/card-screen/types';
import { deviceWalletFor } from '@app/screens/card-screen/utils/device-wallets';
import {
  FAKE_WALLET_SHEET_MS,
  fakeCardProvisioningData,
  fakeMeaWalletSdk,
} from '@app/screens/card-screen/utils/fake-meawallet-sdk';
import { Platform } from 'react-native';

const card = { cardId: 'card-1', lastFour: '4242' };
/** The screen that asked is still in front, so the sheet opens. */
const isAskerInFront = () => true;

/** Runs an add through the real device-wallet mapping, past the fake sheet's pause. */
const addWith = async (mode: FakeDeviceWalletMode): Promise<WalletAddResult> => {
  const data = await fakeCardProvisioningData(card.cardId);
  const result = deviceWalletFor(fakeMeaWalletSdk(mode)).add(card, data, isAskerInFront);
  /** Settled before the timers run, so a rejection is never left unhandled. */
  const settled = result.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await jest.advanceTimersByTimeAsync(FAKE_WALLET_SHEET_MS);
  const outcome = await settled;
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
};

describe.each(['ios', 'android'] as const)('fake MeaWallet SDK on %s', (os) => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('always has room for the card', async () => {
    const wallet = deviceWalletFor(fakeMeaWalletSdk(FakeDeviceWalletMode.Adds));

    await expect(wallet.eligibility(card)).resolves.toBe(WalletEligibility.Eligible);
  });

  it('adds the card', async () => {
    await expect(addWith(FakeDeviceWalletMode.Adds)).resolves.toBe(WalletAddResult.Added);
  });

  it('reads as the user backing out of the sheet', async () => {
    await expect(addWith(FakeDeviceWalletMode.Cancels)).resolves.toBe(WalletAddResult.Cancelled);
  });

  it('fails the add', async () => {
    await expect(addWith(FakeDeviceWalletMode.Fails)).rejects.toThrow(
      'Fake device wallet: the wallet refused the card',
    );
  });

  it('keeps the sheet open for a moment before answering', async () => {
    const data = await fakeCardProvisioningData(card.cardId);
    let isDone = false;
    const result = deviceWalletFor(fakeMeaWalletSdk(FakeDeviceWalletMode.Adds))
      .add(card, data, isAskerInFront)
      .then(() => {
        isDone = true;
      });

    await jest.advanceTimersByTimeAsync(FAKE_WALLET_SHEET_MS - 1);
    expect(isDone).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    await result;
    expect(isDone).toBe(true);
  });
});

describe('fakeCardProvisioningData', () => {
  it('makes up the data for the card it is asked about', async () => {
    const data = await fakeCardProvisioningData('card-9');

    expect(data.processorCardId).toBe('fake-processor-card-9');
    expect(data.cardSecret).toBe('fake-secret-card-9');
    expect(data.address?.countryCode).toBe('SV');
  });
});
