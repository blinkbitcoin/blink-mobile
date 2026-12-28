/* Firebase Remote Config, as the app meets it. */
import { Platform } from 'react-native';
import { killApp, phone } from './phone';
import { outcome, outOfTheBox, startWith } from './testing';

type Library = typeof import('@react-native-firebase/remote-config');
const LIBRARY = '@react-native-firebase/remote-config';
const start = () => {
  const library: Library = startWith(LIBRARY);
  return { ...library, config: library.getRemoteConfig() };
};

beforeEach(outOfTheBox);

describe('a value', () => {
  it('is the app’s own default until a fetch, and the console’s after it', async () => {
    phone().remoteConfig.console = { greeting: 'from the console' };
    const { config, getValue, fetchAndActivate } = start();
    config.defaultConfig = { greeting: 'shipped' };
    expect(config.defaultConfig).toEqual({ greeting: 'shipped' });
    expect(getValue(config, 'greeting').asString()).toBe('shipped');
    expect(getValue(config, 'greeting').getSource()).toBe('default');

    expect(await fetchAndActivate(config)).toBe(true);

    expect(getValue(config, 'greeting').asString()).toBe('from the console');
    expect(getValue(config, 'greeting').getSource()).toBe('remote');
  });

  it('reads as nothing when nobody set it', () => {
    const { config, getValue } = start();
    const value = getValue(config, 'unknown');
    expect([value.asString(), value.asNumber(), value.asBoolean(), value.getSource()]).toEqual([
      '',
      0,
      false,
      'static',
    ]);
  });

  it('reads as a boolean and a number the way Firebase reads them', () => {
    const { config, getValue } = start();
    config.defaultConfig = { yes: 'Yes', on: true, no: 'no', ten: 10, word: 'ten' };
    expect(['yes', 'on', 'no', 'ten'].map((key) => getValue(config, key).asBoolean())).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(['ten', 'word'].map((key) => getValue(config, key).asNumber())).toEqual([10, 0]);
  });
});

describe('a fetch', () => {
  it('says whether it changed anything', async () => {
    phone().remoteConfig.console = { key: 'one' };
    const { config, fetchAndActivate } = start();
    expect(config.lastFetchStatus).toBe('no_fetch_yet');
    expect(await fetchAndActivate(config)).toBe(true);
    expect(await fetchAndActivate(config)).toBe(false);
    expect(config.lastFetchStatus).toBe('success');
    expect(config.fetchTimeMillis).toBeGreaterThan(0);
  });

  it('brings nothing for an app that was killed', async () => {
    phone().remoteConfig.console = { greeting: 'from the console' };
    const { config, fetchAndActivate } = start();
    killApp();
    expect(await outcome(fetchAndActivate(config))).toBe('nothing');
    expect(phone().remoteConfig.activated.size).toBe(0);
  });

  it('fails with the phone offline, and leaves the values as they were', async () => {
    phone().remoteConfig.console = { key: 'one' };
    const { config, fetchAndActivate, getValue } = start();
    phone().online = false;
    await expect(fetchAndActivate(config)).rejects.toMatchObject({ code: 'remoteConfig/failure' });
    expect(config.lastFetchStatus).toBe('failure');
    expect(getValue(config, 'key').getSource()).toBe('static');
  });

  it('is kept on the phone: the next start has it once the library is ready', async () => {
    phone().remoteConfig.console = { key: 'one' };
    const first = start();
    await first.fetchAndActivate(first.config);
    killApp();

    const { config, ensureInitialized, getValue } = start();
    expect(getValue(config, 'key').getSource()).toBe('static');
    expect(config.fetchTimeMillis).toBe(-1);
    await ensureInitialized(config);
    expect(getValue(config, 'key').asString()).toBe('one');
    expect(config.fetchTimeMillis).toBeGreaterThan(0);
  });

  it(`never made reads as ${Platform.OS === 'android' ? -1 : 0} on ${Platform.OS}`, async () => {
    const { config, ensureInitialized } = start();
    await ensureInitialized(config);
    expect(config.fetchTimeMillis).toBe(Platform.OS === 'android' ? -1 : 0);
  });
});

describe('the settings', () => {
  it('start as the library’s own and change one at a time', () => {
    const { config } = start();
    expect(config.settings.minimumFetchIntervalMillis).toBe(43_200_000);
    config.settings = { minimumFetchIntervalMillis: 0 } as typeof config.settings;
    expect(config.settings).toMatchObject({
      minimumFetchIntervalMillis: 0,
      fetchTimeoutMillis: 60_000,
    });
  });
});

it('fails by name on what is not simulated', () => {
  const library = startWith(LIBRARY);
  expect(() => library.setLogLevel).toThrow('setLogLevel is not simulated');
  expect(() => library.default().reset).toThrow('remote-config.reset is not simulated');
});
