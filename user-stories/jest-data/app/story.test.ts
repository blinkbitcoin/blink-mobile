/*
 * How a generated story becomes a test, and which app that test starts. The module is loaded
 * anew for each case, with the run's settings of that case, a list of its own in place of
 * Jest's `it`, and a driver that only notes what it is asked: no app is started, and nothing
 * is asked of a backend.
 */
import { Platform } from 'react-native';
import type { AppUnderTest } from '../driver/driver';

const phoneIs = Platform.OS as 'android' | 'ios';
const SETTINGS = [
  'STORY_BACKEND_PORT',
  'STORY_FIXTURES_URL',
  'STORY_PROXY_PORT',
  'STORY_BREEZ_NODE',
] as const;
type Settings = Partial<Record<(typeof SETTINGS)[number], string>>;
type Registered = { name: string; skipped: boolean; run: () => Promise<void> };

const load = (settings: Settings = {}) => {
  const registered: Registered[] = [];
  const started: AppUnderTest[] = [];
  const done: string[] = [];
  class NotingDriver {
    readonly depth = 3;
    constructor(app: AppUnderTest) {
      started.push(app);
    }
    async tap({ text: what }: { text: string }) {
      done.push(`tap ${what}`);
      if (what === 'nothing') throw new Error(`no ${what} on the screen`);
      if (what === 'words') throw 'only words';
    }
    async isVisible({ text }: { text: string }) {
      return text === 'Send';
    }
    async setSwitch(_what: unknown, _on: boolean, after: () => Promise<void>) {
      await after();
    }
    async stop() {
      done.push('stop');
    }
  }
  const before = SETTINGS.map((name) => [name, process.env[name]] as const);
  for (const name of SETTINGS) {
    delete process.env[name];
    if (settings[name] !== undefined) process.env[name] = settings[name];
  }
  let module = null as unknown as typeof import('./story');
  let phoneModule = null as unknown as typeof import('../phone/phone');
  const { it: jestIt } = globalThis;
  try {
    jest.isolateModules(() => {
      jest.doMock('../driver/driver', () => ({ Driver: NotingDriver, START_MS: 1234 }));
      phoneModule = jest.requireActual('../phone/phone');
      module = jest.requireActual('./story');
    });
  } finally {
    jest.dontMock('../driver/driver');
    for (const [name, value] of before) {
      delete process.env[name];
      if (value !== undefined) process.env[name] = value;
    }
  }
  phoneModule.factoryReset();
  /** What `it` was given while these stories registered. */
  const register = (stories: (story: typeof module.story) => void): Registered[] => {
    const list = (skipped: boolean) => (name: string, run: () => Promise<void>) =>
      registered.push({ name, skipped, run });
    globalThis.it = Object.assign(list(false), { skip: list(true) }) as unknown as typeof jestIt;
    try {
      stories(module.story);
    } finally {
      globalThis.it = jestIt;
    }
    return registered;
  };
  /** The app a story starts, as the driver is given it. */
  const app = async (build: 'debug' | 'release' = 'debug'): Promise<AppUnderTest> => {
    const [{ run }] = register((story) =>
      build === 'release' ? story.onReleaseBuild('any', noSteps) : story('any', noSteps),
    ).slice(-1);
    await run();
    return started[started.length - 1];
  };
  return { module, phone: phoneModule.phone, register, app, done };
};
const noSteps = async () => {};
const failureOf = (run: () => Promise<void>): Promise<unknown> =>
  run().then(
    () => null,
    (error: unknown) => error,
  );

describe('a story', () => {
  it('is one test of its name, on a debug build of the phone this run is', async () => {
    const { register, phone, done } = load();
    const [story, ...rest] = register((of) =>
      of('sending works', async (app) => {
        await app.tap({ text: 'Send' });
      }),
    );
    expect(rest).toEqual([]);
    expect(story).toMatchObject({ name: 'sending works', skipped: false });
    await story.run();
    expect(phone()).toMatchObject({ platform: phoneIs, build: 'debug' });
    expect(done).toEqual(['tap Send', 'stop']);
  });

  it('gives the generated stories the time a start may take', () => {
    expect(load().module.START_MS).toBe(1234);
  });

  it('gets what a step answers, and what the driver holds that is no step', async () => {
    const got: unknown[] = [];
    const [story] = load().register((of) =>
      of('reads', async (app) => {
        got.push(
          await app.isVisible({ text: 'Send' }),
          (app as unknown as { depth: number }).depth,
        );
      }),
    );
    await story.run();
    expect(got).toEqual([true, 3]);
  });

  it('fails naming the step that failed, counted from the first, and stops the app', async () => {
    const { register, done } = load();
    const [story] = register((of) =>
      of('fails', async (app) => {
        await app.tap({ text: 'Send' });
        await app.tap({ text: 'nothing' });
      }),
    );
    expect(await failureOf(story.run)).toMatchObject({
      message: 'no nothing on the screen\nat step 2: tap({"text":"nothing"})',
    });
    expect(done).toEqual(['tap Send', 'tap nothing', 'stop']);
  });

  it('names only the innermost of steps within steps, and once', async () => {
    const [story] = load().register((of) =>
      of('fails', async (app) => {
        await app.setSwitch({ text: 'Dark' }, true, async () => {
          await app.tap({ text: 'nothing' });
        });
      }),
    );
    expect(await failureOf(story.run)).toMatchObject({
      message: 'no nothing on the screen\nat step 2: tap({"text":"nothing"})',
    });
  });

  it('leaves the steps a step was given out of its name', async () => {
    const [story] = load().register((of) =>
      of('fails', async (app) => {
        await app.setSwitch({ text: 'Dark' }, true, () => Promise.reject(new Error('gave up')));
      }),
    );
    expect(await failureOf(story.run)).toMatchObject({
      message: 'gave up\nat step 1: setSwitch({"text":"Dark"}, true)',
    });
  });

  it('fails with what was thrown when that is no error', async () => {
    const { register, done } = load();
    const [story] = register((of) =>
      of('fails', async (app) => {
        await app.tap({ text: 'words' });
      }),
    );
    expect(await failureOf(story.run)).toBe('only words');
    expect(done).toContain('stop');
  });

  it('fails when the app asked an outside host nobody listed, and still stops the app', async () => {
    const { register, phone, done } = load();
    const [story] = register((of) =>
      of('asks around', async () => {
        phone().refused.push('https://tracker.example');
      }),
    );
    expect(String(await failureOf(story.run))).toContain('https://tracker.example');
    expect(done).toEqual(['stop']);
  });
});

describe('a story that cannot run everywhere', () => {
  it('runs on Android alone, and is skipped on an iPhone with why', async () => {
    const { register, phone, done } = load();
    const [story] = register((of) => of.onAndroid('back key', 'an iPhone has none', noSteps));
    if (phoneIs === 'android') {
      expect(story).toMatchObject({ name: 'back key', skipped: false });
      await story.run();
      expect(phone().build).toBe('debug');
      expect(done).toEqual(['stop']);
    } else {
      expect(story).toMatchObject({
        name: 'back key [Android only: an iPhone has none]',
        skipped: true,
      });
      expect(story.run()).toBeUndefined();
    }
  });

  it('runs on an iPhone alone, and is skipped on Android with why', async () => {
    const { register, done } = load();
    const [story] = register((of) => of.onIphone('share sheet', 'Android saves it', noSteps));
    if (phoneIs === 'ios') {
      expect(story).toMatchObject({ name: 'share sheet', skipped: false });
      await story.run();
      expect(done).toEqual(['stop']);
    } else {
      expect(story).toMatchObject({
        name: 'share sheet [iPhone only: Android saves it]',
        skipped: true,
      });
      expect(story.run()).toBeUndefined();
    }
  });

  it('runs on a release build when it is about one', async () => {
    const { register, phone } = load();
    const [story] = register((of) => of.onReleaseBuild('no test links', noSteps));
    expect(story).toMatchObject({ name: 'no test links', skipped: false });
    await story.run();
    expect(phone().build).toBe('release');
  });

  it('runs on a release build on Android alone when it is about both', async () => {
    const { register, phone } = load();
    const [story] = register((of) => of.onReleaseBuild.onAndroid('both', 'as above', noSteps));
    expect(story.skipped).toBe(phoneIs === 'ios');
    if (phoneIs === 'android') {
      await story.run();
      expect(phone().build).toBe('release');
    }
  });

  it('runs on a release build on an iPhone alone when it is about both', async () => {
    const { register, phone } = load();
    const [story] = register((of) => of.onReleaseBuild.onIphone('both', 'as above', noSteps));
    expect(story.skipped).toBe(phoneIs === 'android');
    if (phoneIs === 'ios') {
      await story.run();
      expect(phone().build).toBe('release');
    }
  });

  it('is skipped with why when it needs a physical phone or what nobody has', () => {
    const skipped = load().register((of) => {
      of.needsPhone('scanning', 'a camera');
      of.blocked('a card', 'a card processor');
    });
    expect(skipped).toMatchObject([
      { name: 'scanning [needs a physical phone: a camera]', skipped: true },
      { name: 'a card [blocked: a card processor]', skipped: true },
    ]);
    for (const { run } of skipped) expect(run()).toBeUndefined();
  });
});

describe('the app a story starts', () => {
  it('is Blink', async () => {
    const app = await load().app();
    expect(app.load()).toBe(jest.requireActual('@app/app').App);
  });

  it('has the local backend in place of staging, and production out of reach', async () => {
    const app = await load().app();
    expect(app.standIns).toEqual({
      'https://api.staging.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
    });
    expect(app.fixturesUrl).toBe('http://127.0.0.1:8084');
    expect(app.throughProxy).toBe(false);
  });

  it('has it in place of production too, as a release build', async () => {
    const app = await load().app('release');
    expect(app.standIns).toEqual({
      'https://api.staging.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
      'https://api.blink.sv': 'http://127.0.0.1:8082',
      'wss://ws.blink.sv/graphql': 'ws://127.0.0.1:8082/graphqlws',
    });
  });

  it('asks the backend and the fixtures where the run says they are', async () => {
    const app = await load({
      STORY_BACKEND_PORT: '9001',
      STORY_FIXTURES_URL: 'http://127.0.0.1:9002',
    }).app();
    expect(app.standIns['https://api.staging.blink.sv']).toBe('http://127.0.0.1:9001');
    expect(app.fixturesUrl).toBe('http://127.0.0.1:9002');
    expect(Object.keys(app.servers)).toContain('http://10.0.2.2:9001/btcmap/');
  });

  it("finds each fixture's flow by its file", async () => {
    const { fixtureFlows } = await load().app();
    expect(fixtureFlows.account).toBe(
      `${process.cwd()}/user-stories/adapter/fixtures/account.yaml`,
    );
  });

  it('is answered by the test for a wallet’s mode and for the places on the map', async () => {
    const { servers } = await load().app();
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
    expect((await load().app()).reachable).toEqual([]);
    const { reachable } = await load({ STORY_BREEZ_NODE: '/nowhere/index.js' }).app();
    expect(reachable).toContain('.breez.technology');
    expect(reachable.filter((host) => host.includes('blink'))).toEqual([]);
  });
});

describe('what a story holds in its hands', () => {
  it('is the phone’s own to have, whether or not a proxy is in front of the backend', async () => {
    for (const settings of [{}, { STORY_PROXY_PORT: '8085' }]) {
      const { app, phone } = load(settings);
      const { localFixtures } = await app();
      expect(await localFixtures?.hardware({ finger: 'enrolled' })).toEqual({});
      expect(phone().biometrics.enrolled).toBe(true);
    }
  });
});

describe('a network fault', () => {
  it('is the phone’s own to apply, by name and from an account’s start', async () => {
    const { app, phone } = load();
    const { localFixtures, onPhone } = await app();
    expect(onPhone?.('account', { faults: 'currency-list', level: '1' })).toEqual({ level: '1' });
    expect(phone().faults.names).toEqual(['currency-list']);
    const turned = await localFixtures?.['network-fault']({ name: 'backend-down', on: 'true' });
    expect(turned).toEqual({ on: 'currency-list,backend-down' });
    expect(phone().faults.names).toEqual(['currency-list', 'backend-down']);
  });

  it('is gone with the next account, which starts on a whole network', async () => {
    const { app, phone } = load();
    const { onPhone } = await app();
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
    const { onPhone } = await app();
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
    const app = await proxied().app('release');
    expect(app.throughProxy).toBe(true);
    expect(app.standIns).toEqual({
      'http://localhost:8082': 'http://127.0.0.1:9100',
      'ws://localhost:8082': 'ws://127.0.0.1:9100',
      'http://127.0.0.1:8082': 'http://127.0.0.1:9100',
      'ws://127.0.0.1:8082': 'ws://127.0.0.1:9100',
      'http://10.0.2.2:8082': 'http://127.0.0.1:9100',
      'ws://10.0.2.2:8082': 'ws://127.0.0.1:9100',
      'https://api.staging.blink.sv': 'http://127.0.0.1:9100',
      'wss://ws.staging.blink.sv/graphql': 'ws://127.0.0.1:9100/graphqlws',
      'https://api.blink.sv': 'http://127.0.0.1:9100',
      'wss://ws.blink.sv/graphql': 'ws://127.0.0.1:9100/graphqlws',
    });
  });

  it('leaves the faults and the places on the map to the proxy', async () => {
    const { app, phone } = proxied();
    const { localFixtures, onPhone, servers } = await app();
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
    expect((await load().app()).debugOnly(link)).toBe(why);
  });
});
