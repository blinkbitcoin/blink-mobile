/*
 * The phone's password manager, held to the app's own backup code: what a story about saving
 * the wallet's phrase to a password manager stands on. No story reaches the iPhone half yet,
 * since the app hides that button on an iPhone; this is what says the phone carries it.
 */
import { CredentialError } from '@app/screens/self-custodial/onboarding/hooks/use-credential-backup';
import { phone } from '@blinkbitcoin/story-contract/jest';
import { factoryReset, outOfTheBox, startWith } from '@blinkbitcoin/story-contract/jest/testing';
import { Platform } from 'react-native';

const PHRASE =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';

type Backup = typeof import('@app/screens/self-custodial/onboarding/hooks/use-credential-backup');
/** A start of the app: its own backup code, rendered as a screen would use it. */
const backup = async () => {
  jest.resetModules();
  const { act, renderHook } = jest.requireActual<typeof import('@testing-library/react-native')>(
    '@testing-library/react-native/pure',
  );
  const { useCredentialBackup } = jest.requireActual<Backup>(
    '@app/screens/self-custodial/onboarding/hooks/use-credential-backup',
  );
  const { result } = await renderHook(() => useCredentialBackup());
  return { act, hook: result };
};
const save = async (wallet: string, phrase: string) => {
  const { act, hook } = await backup();
  return act(() => hook.current.save(wallet, phrase));
};
const read = async () => {
  const { act, hook } = await backup();
  return act(() => hook.current.read());
};
const reinstalled = (): void => {
  const { platform, passwordManager, keychain } = phone();
  factoryReset();
  phone().platform = platform;
  // What is not the app's own outlives it: the person's password manager, and an iPhone's keychain.
  phone().passwordManager = passwordManager;
  if (platform === 'ios') phone().keychain = keychain;
};

describe(`the password manager on ${Platform.OS}`, () => {
  beforeEach(outOfTheBox);

  if (Platform.OS === 'android') {
    it('has nowhere to save without a password manager, as an emulator out of the box', async () => {
      const saved = await save('wallet-1', PHRASE);
      expect(saved).toMatchObject({ success: false, error: CredentialError.NoProvider });
    });

    it('finds nothing to restore before anything was saved', async () => {
      phone().passwordManager.present = true;
      expect((await read()).success).toBe(false);
    });
  }

  it('saves the phrase and reads it back after the app was installed again', async () => {
    phone().passwordManager.present = true;

    expect(await save('wallet-1', PHRASE)).toEqual({ success: true });
    reinstalled();

    expect(await read()).toEqual({
      success: true,
      walletIdentifier: 'wallet-1',
      mnemonic: PHRASE,
    });
  });

  if (Platform.OS === 'ios') {
    it('finds nothing in the iCloud Keychain before anything was saved', async () => {
      expect(await read()).toEqual({
        success: false,
        error: CredentialError.NoProvider,
      });
    });

    it('keeps an iCloud item apart from one that stays on the phone', async () => {
      const Keychain = startWith('react-native-keychain');
      await Keychain.setInternetCredentials('blink.sv', 'local', 'only here');

      // The app asks for the synchronized item; the one saved without that is another item.
      expect(await Keychain.getInternetCredentials('blink.sv', { cloudSync: true })).toBe(false);
      expect(await Keychain.getInternetCredentials('blink.sv')).toMatchObject({
        username: 'local',
      });
    });
  }
});
