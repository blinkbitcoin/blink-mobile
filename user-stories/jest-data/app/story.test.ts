/*
 * Which app a story starts. The module is loaded anew for each case, with the run's settings of
 * that case, and only what it gives story-contract is read: no app is started, and nothing is
 * asked of a backend.
 */
import { resolve } from 'node:path';
import type { AppUnderTest } from '@blinkbitcoin/story-contract/jest';

const SETTINGS = [
  'STORY_BACKEND_PORT',
  'STORY_FIXTURES_URL',
  'STORY_PROXY_PORT',
  'BREEZ_API_KEY',
] as const;
type Settings = Partial<Record<(typeof SETTINGS)[number], string>>;
type Library = typeof import('@blinkbitcoin/story-contract/jest');
type Apps = Record<'app' | 'released', AppUnderTest>;

const load = (settings: Settings = {}) => {
  const before = SETTINGS.map((name) => [name, process.env[name]] as const);
  for (const name of SETTINGS) {
    delete process.env[name];
    if (settings[name] !== undefined) process.env[name] = settings[name];
  }
  let apps = null as unknown as Apps;
  let library = null as unknown as Library;
  try {
    jest.isolateModules(() => {
      library = jest.requireActual<Library>('@blinkbitcoin/story-contract/jest');
      const storiesOf = (given: Apps) => {
        apps = given;
      };
      jest.doMock('@blinkbitcoin/story-contract/jest', () => ({ ...library, storiesOf }));
      jest.requireActual('./story');
    });
  } finally {
    jest.dontMock('@blinkbitcoin/story-contract/jest');
    for (const [name, value] of before) {
      delete process.env[name];
      if (value !== undefined) process.env[name] = value;
    }
  }
  jest.requireActual('@blinkbitcoin/story-contract/jest/testing').factoryReset();
  return {
    phone: library.phone,
    app: (build: 'debug' | 'release' = 'debug') => (build === 'release' ? apps.released : apps.app),
  };
};

/** Every address the app may ask the local backend at, and where the run has it. */
const localBackend = (port: string) =>
  Object.fromEntries(
    ['localhost', '127.0.0.1', '10.0.2.2'].flatMap((host) => [
      [`http://${host}:8082`, `http://127.0.0.1:${port}`],
      [`ws://${host}:8082`, `ws://127.0.0.1:${port}`],
    ]),
  );

describe('the app a story starts', () => {
  it('is Blink', async () => {
    const app = load().app();
    expect(app.load()).toBe(jest.requireActual('@app/app').App);
    expect(app.ownSchemes).toEqual(['blink']);
  });

  it('has the local backend in place of staging, and production out of reach', async () => {
    const app = load().app();
    expect(app.standIns).toEqual({
      ...localBackend('8082'),
      'https://api.staging.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
    });
    expect(app.fixturesUrl).toBe('http://127.0.0.1:8084');
    expect(app.throughProxy).toBe(false);
  });

  it('has it in place of production too, as a release build', async () => {
    const app = load().app('release');
    expect(app.standIns).toEqual({
      ...localBackend('8082'),
      'https://api.staging.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
      'https://api.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
    });
  });

  it('asks the backend and the fixtures where the run says they are', async () => {
    const app = load({
      STORY_BACKEND_PORT: '9001',
      STORY_FIXTURES_URL: 'http://127.0.0.1:9002',
    }).app();
    // The app itself has no Metro to read a port from, so it asks 8082 whatever the run says.
    expect(app.standIns).toEqual({
      ...localBackend('9001'),
      'https://api.staging.blink.sv': 'http://127.0.0.1:9001',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:9001/graphqlws',
    });
    expect(app.fixturesUrl).toBe('http://127.0.0.1:9002');
    expect(Object.keys(app.servers)).toContain('http://10.0.2.2:8082/btcmap/');
  });

  it("finds each fixture's flow by its file", async () => {
    const { fixtureFlows } = load().app();
    expect(fixtureFlows.account).toBe(resolve(__dirname, '../../adapter/fixtures/account.yaml'));
  });

  it('is answered by the test for a wallet’s mode and for the places on the map', async () => {
    const { servers } = load().app();
    expect(Object.keys(servers)).toEqual([
      'https://staging.blink.sv/lnurlpay/',
      'http://localhost:8082/btcmap/',
      'http://127.0.0.1:8082/btcmap/',
      'http://10.0.2.2:8082/btcmap/',
    ]);
    const places = servers['http://localhost:8082/btcmap/'];
    const asked = (path: string) =>
      places({ url: new URL(`http://localhost:8082${path}`) } as Parameters<typeof places>[0]);
    expect(await asked('/btcmap/v4/places')).toMatchObject({ status: 200 });
    expect(await asked('/elsewhere')).toBeNull();
  });

  it('reaches the wallet’s own network only with the wallet library switched on', async () => {
    expect(load().app().reachable).toEqual([]);
    const { reachable } = load({ BREEZ_API_KEY: 'a key of this test' }).app();
    expect(reachable).toContain('.breez.technology');
    expect(reachable.filter((host) => host.includes('blink'))).toEqual([]);
  });
});

describe('what a story holds in its hands', () => {
  it('is the phone’s own to have, whether or not a proxy is in front of the backend', async () => {
    for (const settings of [{}, { STORY_PROXY_PORT: '8085' }]) {
      const { app, phone } = load(settings);
      const { localFixtures } = app();
      expect(await localFixtures?.hardware({ finger: 'enrolled' })).toEqual({});
      expect(phone().biometrics.enrolled).toBe(true);
    }
  });
});

describe('a network fault', () => {
  it('is the phone’s own to apply, by name and from an account’s start', async () => {
    const { app, phone } = load();
    const { localFixtures, onPhone } = app();
    expect(onPhone?.('account', { faults: 'currency-list', level: '1' })).toEqual({ level: '1' });
    expect(phone().faults.names).toEqual(['currency-list']);
    const turned = await localFixtures?.['network-fault']({ name: 'backend-down', on: 'true' });
    expect(turned).toEqual({ on: 'currency-list,backend-down' });
    expect(phone().faults.names).toEqual(['currency-list', 'backend-down']);
  });

  it('is gone with the next account, which starts on a whole network', async () => {
    const { app, phone } = load();
    const { onPhone } = app();
    onPhone?.('account', { faults: 'backend-down' });
    expect(onPhone?.('invoice', { amount: '5' })).toEqual({ amount: '5' });
    expect(phone().faults.names).toEqual(['backend-down']);
    onPhone?.('account', {});
    expect(phone().faults.names).toEqual([]);
  });
});

describe('a person who refused the app their location for good', () => {
  it.each([
    ['', {}],
    [' behind the story proxy', { STORY_PROXY_PORT: '9100' }],
  ])('has done so on the phone itself%s, beside what the app is told', async (_where, settings) => {
    const { app, phone } = load(settings);
    const { onPhone } = app();
    const asked = { name: 'dev-scenario', on: 'map:location-blocked' };
    expect(onPhone?.('dev-switch', { ...asked, on: 'map:location-error' })).toBeDefined();
    expect([...phone().permissions]).toEqual([]);
    expect(onPhone?.('dev-switch', asked)).toEqual(asked);
    expect(Object.fromEntries(phone().permissions)).toEqual({
      'ios.permission.LOCATION_WHEN_IN_USE': 'blocked',
      'android.permission.ACCESS_FINE_LOCATION': 'blocked',
    });
  });
});

describe('behind the story proxy', () => {
  const proxied = () => load({ STORY_PROXY_PORT: '9100' });

  it('sends every address of the backend through the proxy', async () => {
    const app = proxied().app('release');
    expect(app.throughProxy).toBe(true);
    expect(app.standIns).toEqual({
      ...localBackend('9100'),
      'https://api.staging.blink.sv': 'http://127.0.0.1:9100',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:9100/graphqlws',
      'https://api.blink.sv': 'http://127.0.0.1:9100',
      'wss://ws.blink.sv/graphql': 'ws://127.0.0.1:9100/graphqlws',
    });
  });

  it('leaves the faults and the places on the map to the proxy', async () => {
    const { app, phone } = proxied();
    const { localFixtures, onPhone, servers } = app();
    expect(Object.keys(localFixtures ?? {})).toEqual(['hardware']);
    expect(onPhone?.('account', { faults: 'backend-down' })).toEqual({ faults: 'backend-down' });
    expect(phone().faults.names).toEqual([]);
    expect(Object.keys(servers)).toEqual(['https://staging.blink.sv/lnurlpay/']);
  });
});

describe('what a link asks that a store build has not', () => {
  it.each([
    ['blink://dev-login?token=abc', 'it logs the app in with a session token'],
    ['blink://dev-login?token=abc&scenario=card', 'it logs the app in with a session token'],
    ['blink://dev-login?scenario=card', 'it sets a developer scenario'],
    ['blink://dev-switch?name=btcmap-fixture', 'it sets a developer switch'],
    ['blink://dev-login', null],
    ['blink://dev-login?token=', null],
    ['blink://settings', null],
    ['https://pay.blink.sv/dev-login?token=abc', null],
    ['lightning:lnbc1', null],
    ['no link at all', null],
  ])('%s: %s', async (link, why) => {
    expect(load().app().debugOnly(link)).toBe(why);
  });
});
