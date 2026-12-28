/*
 * Where the app keeps things: AsyncStorage, the keychain, the older secure key store and the
 * clipboard, each as the app meets it.
 */
import { Platform } from 'react-native';
import { killApp, phone } from './phone';
import { outcome, outOfTheBox, startWith } from './testing';

const ASYNC_STORAGE = '@react-native-async-storage/async-storage';
const asyncStorage = () => startWith(ASYNC_STORAGE).default;

beforeEach(outOfTheBox);

describe('AsyncStorage', () => {
  it('gives back what was stored, and null for what was not', async () => {
    const storage = asyncStorage();
    expect(await storage.getItem('key')).toBeNull();
    await storage.setItem('key', 'value');
    expect(await storage.getItem('key')).toBe('value');
    await storage.removeItem('key');
    expect(await storage.getItem('key')).toBeNull();
  });

  it('takes and gives several at once', async () => {
    const storage = asyncStorage();
    await storage.setMany({ one: '1', two: '2', three: '3' });
    expect(await storage.getMany(['one', 'none'])).toEqual({ one: '1', none: null });
    await storage.removeMany(['one', 'two']);
    expect(await storage.getAllKeys()).toEqual(['three']);
    await storage.clear();
    expect(await storage.getAllKeys()).toEqual([]);
  });

  it('is the same storage whoever opens it', async () => {
    const library = startWith(ASYNC_STORAGE);
    await library.createAsyncStorage('any').setItem('key', 'value');
    expect(await library.default.getItem('key')).toBe('value');
  });

  it('is there again after the app was started anew', async () => {
    await asyncStorage().setItem('key', 'value');
    killApp();
    expect(await asyncStorage().getItem('key')).toBe('value');
  });

  it('neither answers nor changes for an app that was killed', async () => {
    const storage = asyncStorage();
    await storage.setItem('key', 'value');
    killApp();
    expect(await outcome(storage.getItem('key'))).toBe('nothing');
    expect(await outcome(storage.setItem('key', 'too late'))).toBe('nothing');
    expect(phone().storage.get('key')).toBe('value');
  });

  it('fails by name on what is not simulated', () => {
    expect(() => asyncStorage().multiMerge).toThrow('async-storage.multiMerge is not simulated');
  });
});

describe('the keychain', () => {
  const keychain = () => startWith('react-native-keychain');

  it('keeps a name and password for each service, one for the app when none is named', async () => {
    const library = keychain();
    expect(await library.getGenericPassword()).toBe(false);
    await library.setGenericPassword('ann', 'one');
    await library.setGenericPassword('bob', 'two', { service: 'other' });
    expect(await library.getGenericPassword()).toEqual({
      service: 'default',
      storage: 'keychain',
      username: 'ann',
      password: 'one',
    });
    // The library takes a service by its name alone too.
    expect(await library.getGenericPassword('other')).toMatchObject({ username: 'bob' });
    expect(await library.hasGenericPassword({ service: 'other' })).toBe(true);
  });

  it('remembers when an entry may be read', async () => {
    const library = keychain();
    const accessible = library.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY;
    await library.setGenericPassword('ann', 'one', { accessible });
    expect(phone().keychain.get('default')?.accessible).toBe(
      'AccessibleWhenUnlockedThisDeviceOnly',
    );
  });

  it('forgets a service without touching the others', async () => {
    const library = keychain();
    await library.setGenericPassword('ann', 'one', 'first');
    await library.setGenericPassword('bob', 'two', 'second');
    expect(await library.resetGenericPassword({ service: 'first' })).toBe(true);
    expect(await library.hasGenericPassword('first')).toBe(false);
    expect(await library.hasGenericPassword('second')).toBe(true);
  });

  it('keeps a password for each server, apart from a service of that name', async () => {
    const library = keychain();
    await library.setInternetCredentials('blink.sv', 'ann', 'one');
    expect(await library.getInternetCredentials('blink.sv')).toEqual({
      service: 'blink.sv',
      storage: 'keychain',
      username: 'ann',
      password: 'one',
    });
    expect(await library.hasInternetCredentials('blink.sv')).toBe(true);
    expect(await library.hasGenericPassword('blink.sv')).toBe(false);
  });

  it('forgets a server by its name, or by the options that name it', async () => {
    const library = keychain();
    for (const named of ['blink.sv', { server: 'blink.sv' }]) {
      await library.setInternetCredentials('blink.sv', 'ann', 'one');
      await library.resetInternetCredentials(named);
      expect(await library.hasInternetCredentials('blink.sv')).toBe(false);
    }
  });

  const apart = Platform.OS === 'ios';
  it(`${apart ? 'keeps a cloud item apart from a local one' : 'has one item for both, cloud or not'} on ${Platform.OS}`, async () => {
    const library = keychain();
    await library.setInternetCredentials('blink.sv', 'ann', 'one', { cloudSync: true });
    expect(await library.hasInternetCredentials('blink.sv')).toBe(!apart);
    expect(await library.getInternetCredentials('blink.sv', { cloudSync: true })).toMatchObject({
      username: 'ann',
    });
  });

  it('is reached by name and by its default export alike', async () => {
    const library = keychain();
    await library.default.setGenericPassword('ann', 'one');
    expect(await library.hasGenericPassword()).toBe(true);
  });

  it('fails by name on what is not simulated', () => {
    expect(() => keychain().requestSharedWebCredentials).toThrow('is not simulated');
  });
});

describe('the secure key store', () => {
  const store = () => startWith('react-native-secure-key-store').default;

  it('gives back what was stored, across starts of the app', async () => {
    expect(store().setResetOnAppUninstallTo(false)).toBe(true);
    await store().set('pin', '1234', {});
    killApp();
    expect(await store().get('pin')).toBe('1234');
  });

  it('fails with the library’s 404 for a key it does not have', async () => {
    await store().set('pin', '1234', {});
    await store().remove('pin');
    await expect(store().get('pin')).rejects.toMatchObject({ code: '404' });
  });
});

describe('the clipboard', () => {
  const clipboard = () => startWith('@react-native-clipboard/clipboard').default;

  it('holds what was copied last, whichever start of the app copied it', async () => {
    expect(await clipboard().hasString()).toBe(false);
    clipboard().setString('copied');
    killApp();
    expect(await clipboard().hasString()).toBe(true);
    expect(await clipboard().getString()).toBe('copied');
  });
});

describe('what a killed app left running', () => {
  it('neither reads nor changes the keychain, the key store and the clipboard', async () => {
    const start = () => ({
      keychain: startWith('react-native-keychain'),
      keys: startWith('react-native-secure-key-store').default,
      clipboard: startWith('@react-native-clipboard/clipboard').default,
    });
    const old = start();
    await old.keychain.setGenericPassword('user', 'secret');
    await old.keys.set('pin', '1234');
    old.clipboard.setString('copied');
    killApp();

    old.clipboard.setString('too late');
    for (const call of [
      old.keychain.setGenericPassword('user', 'too late'),
      old.keychain.default.resetGenericPassword(),
      old.keys.set('pin', 'too late'),
      old.clipboard.getString(),
    ])
      expect(await outcome(call)).toBe('nothing');

    const now = start();
    expect(await now.keychain.getGenericPassword()).toMatchObject({ password: 'secret' });
    expect(await now.keys.get('pin')).toBe('1234');
    expect(await now.clipboard.getString()).toBe('copied');
  });
});
