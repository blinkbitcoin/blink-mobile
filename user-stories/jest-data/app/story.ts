// Blink's part of the Jest data adapter: which app to start, where its fixtures are, and which
// outside hosts its phone may reach. Everything a story does is in ../driver, and the flows
// that log the app in are the Maestro ones (adapter/fixtures), named in the generated
// fixture-flows.json from story-contract.config.mts.
import { resolve } from 'node:path';
import {
  faultsFromStart,
  type Network,
  networkFaultFixture,
} from '../../adapter/fixtures/network-fault.mts';
import { btcMap } from '../../adapter/network/btcmap.mts';
import { type AppUnderTest, Driver } from '../driver/driver';
import { type Phone, phone } from '../phone/phone';
import { breakNetwork, networkQuiet } from '../phone/system';
import fixtureFlows from '../stories/fixture-flows.json';
import { hardware } from './hardware';
import { blinkLnurlServer } from './lnurl-server';

export { START_MS } from '../driver/driver';

const BACKEND_PORT = process.env.STORY_BACKEND_PORT ?? '8082';
/**
 * A run may send the app through the story proxy, as an emulator's app is sent
 * (STORY_PROXY_PORT: where `pnpm stories:fixtures` has it listening). The proxy then applies
 * a story's network faults and the phone applies none: the same stories on the other of the
 * two places the rules live, which is how the two are held to agree.
 */
const PROXY_PORT = process.env.STORY_PROXY_PORT;
const VIA_PORT = PROXY_PORT ?? BACKEND_PORT;
/**
 * BTC Map as a story knows it (adapter/network/btcmap.mts), at /btcmap on the local backend's
 * address: where a debug build asks while its test places are switched on. Behind the story
 * proxy the proxy plays it, as it does for an app on an emulator.
 */
const playedBtcMap: Record<
  string,
  (asked: { url: URL }) => { status: number; body: unknown } | null
> = PROXY_PORT
  ? {}
  : Object.fromEntries(
      ['localhost', '127.0.0.1', '10.0.2.2'].map((host) => [
        `http://${host}:${BACKEND_PORT}/btcmap/`,
        ({ url }: { url: URL }) => btcMap(url.pathname),
      ]),
    );
const throughProxy = PROXY_PORT
  ? Object.fromEntries(
      ['localhost', '127.0.0.1', '10.0.2.2'].flatMap((host) => [
        [`http://${host}:${BACKEND_PORT}`, `http://127.0.0.1:${PROXY_PORT}`],
        [`ws://${host}:${BACKEND_PORT}`, `ws://127.0.0.1:${PROXY_PORT}`],
      ]),
    )
  : {};

/** The phone's own network, as the place a story's faults take effect. */
const phoneNetwork: Network = {
  on: () => phone().faults.names,
  quiet: networkQuiet,
  turn: breakNetwork,
};

/**
 * The developer scenario of a person who refused the app their location for good. The app
 * plays the phone's answer to its request; an iPhone also looks the permission up beforehand,
 * so there the phone itself has it refused, as it would be on a person's own.
 */
const LOCATION_REFUSED = 'map:location-blocked';
const LOCATION = [
  'ios.permission.LOCATION_WHEN_IN_USE',
  'android.permission.ACCESS_FINE_LOCATION',
] as const;

const blink: AppUnderTest = {
  load: () => jest.requireActual('@app/app').App,
  // The back button every screen's header carries, which is the way back on an iPhone.
  backButton: { pattern: 'Go back|.*, back' },
  fixturesUrl: process.env.STORY_FIXTURES_URL ?? 'http://127.0.0.1:8084',
  // A network fault is the phone's own to apply, as the fixture service applies it for an
  // emulator (adapter/fixtures/fixtures.mts): asked for by name, or by an account that is to
  // start with it. Through the story proxy the service does both, as for an emulator.
  throughProxy: Boolean(PROXY_PORT),
  // What a story holds in its hands (app/hardware.ts) is the phone's own wherever the faults are.
  localFixtures: {
    hardware,
    ...(PROXY_PORT ? {} : { 'network-fault': networkFaultFixture(phoneNetwork) }),
  },
  onPhone: (name, params) => {
    if (name === 'dev-switch' && params.on === LOCATION_REFUSED)
      for (const permission of LOCATION) phone().permissions.set(permission, 'blocked');
    if (PROXY_PORT || name !== 'account') return params;
    const { faults, ...rest } = params;
    faultsFromStart(phoneNetwork, faults);
    return rest;
  },
  fixtureFlows: Object.fromEntries(
    Object.entries(fixtureFlows).map(([name, flow]) => [name, resolve(process.cwd(), flow)]),
  ),
  // Where the app looks up the country of its address. On an emulator these answer for the
  // machine it runs on; here they never answer, which the app treats as a region it cannot tell.
  // staging.blink.sv is where a regtest wallet's Lightning address lives: Blink's staging, which
  // a test here never reaches. The wallet works without it; an address story would not. What
  // the app itself asks there, a wallet's mode, the test answers (servers, below).
  // BTC Map is where the map's places come from, and the names under its pins whenever the
  // map is close in, as it is around the phone's own position. Without an answer the map shows
  // no names and a search says it failed; a story that needs places switches on the app's test
  // places (the btcmap-fixture developer switch), and the app then asks beside the local
  // backend, where the test plays BTC Map (servers, below).
  unreachable: [
    'ipinfo.io',
    'proxycheck.io',
    'ipapi.co',
    'geo.ipify.org',
    'staging.blink.sv',
    'api.btcmap.org',
    'cdn.static.btcmap.org',
  ],
  // A debug build that was not sent to the local backend talks to Blink's staging servers, and
  // the non-custodial stories start that way. A test here never reaches staging: the local
  // backend, the same software, answers in its place.
  standIns: {
    ...throughProxy,
    'https://api.staging.blink.sv': `http://127.0.0.1:${VIA_PORT}`,
    'wss://ws.staging.blink.sv/graphql': `ws://127.0.0.1:${VIA_PORT}/graphqlws`,
  },
  // Blink's LNURL server on staging, where a test-network wallet's mode is kept: a restore
  // asks it for the mode and, unanswered, asks the person. Only the two routes of the app's
  // own client are played (app/lnurl-server.ts); the rest of that host stays out of reach.
  servers: { 'https://staging.blink.sv/lnurlpay/': blinkLnurlServer(), ...playedBtcMap },
  // What the app asks of Blink's backend that the open-source backend run locally does not
  // have: the circles' welcome profile, and the card holder (the card's own test scenarios
  // answer the rest of the card). The phone's network answers a request for either with a
  // GraphQL error the app takes quietly (phone/absent-fields.ts); refused by the backend's
  // router, each was tried five times more and then put an error over the screen.
  absentOnBackend: ['welcomeProfile', 'cardHolder'],
  // What Blink's Firebase console sets, as a phone that fetches Remote Config gets it: every
  // other key is the default the app ships. Non-custodial accounts are on there, which is
  // the console's word the migration out of a custodial account waits for. The address for
  // feedback is the console's too: the one the app ships is the older feedback@blink.sv, and
  // a phone shows this one once its fetch has landed.
  remoteConfig: { nonCustodialEnabled: 'true', feedbackEmailAddress: 'feedback@blinkbtc.com' },
  // The app's test links (app/config/start-login.ts, dev-switch-link.ts), which a store build has none of: to a
  // release build each is a link it does not know, so it opens and does nothing more. What a
  // link asks for that would then be missing: the account it logs in to, a developer
  // scenario, a developer switch. `blink://dev-login` alone asks for nothing but a start.
  debugOnly: (link) => {
    if (!URL.canParse(link)) return null;
    const { protocol, hostname, searchParams } = new URL(link);
    if (protocol !== 'blink:') return null;
    if (hostname === 'dev-switch') return 'it sets a developer switch';
    if (hostname !== 'dev-login') return null;
    if (searchParams.get('token')) return 'it logs the app in with a session token';
    return searchParams.get('scenario') ? 'it sets a developer scenario' : null;
  },
  // Breez's regtest network, which a non-custodial wallet lives on: the same servers the
  // emulator stories reach. Only with the wallet library switched on (STORY_BREEZ_NODE).
  reachable: process.env.STORY_BREEZ_NODE
    ? [
        '.breez.technology',
        '.spark.lightspark.com',
        'api.lightspark.com',
        '.spark.flashnet.xyz',
        'status.spark.money',
        // The test network's own chain explorer, which the wallet asks for on-chain fees.
        'regtest-mempool.us-west-2.sparkinfra.net',
      ]
    : [],
};

/** Names the story's step in a failure, as Maestro names the command that failed. */
const stepped = (app: Driver): Driver => {
  let step = 0;
  return new Proxy(app, {
    get(target, name) {
      const member = Reflect.get(target, name, target) as unknown;
      if (typeof member !== 'function') return member;
      return async (...args: unknown[]) => {
        step += 1;
        const at = step;
        try {
          return await (member as (...given: unknown[]) => unknown).apply(target, args);
        } catch (error) {
          const shown = args
            .filter((arg) => typeof arg !== 'function')
            .map((arg) => JSON.stringify(arg));
          if (error instanceof Error && !error.message.includes('\nat step '))
            error.message += `\nat step ${at}: ${String(name)}(${shown.join(', ')})`;
          throw error;
        }
      };
    },
  });
};

/**
 * The app as a store ships it. A release build starts on Blink's production servers, and has
 * none of the test links that send a debug build to the local backend. A test never reaches
 * production: the local backend, the same software, answers in its place, as it does for
 * staging. The phone is then one with a connection and Blink up, which is what a story about
 * a release build is written for; with production only out of reach the app would run as on a
 * phone that cannot reach Blink, asking again and again. Only the API is played: every other
 * production host stays out of reach, and a story that asks one fails naming it.
 */
const blinkReleased: AppUnderTest = {
  ...blink,
  standIns: {
    ...blink.standIns,
    'https://api.blink.sv': `http://127.0.0.1:${VIA_PORT}`,
    'wss://ws.blink.sv/graphql': `ws://127.0.0.1:${VIA_PORT}/graphqlws`,
  },
};
type Steps = (app: Driver) => Promise<void>;

/** One story on a virtual phone of its own, on the platform this Jest project runs as. */
export const story = (name: string, steps: Steps, build: Phone['build'] = 'debug'): void => {
  it(name, async () => {
    phone().platform = jest.requireActual('react-native').Platform.OS;
    phone().build = build;
    const app = new Driver(build === 'release' ? blinkReleased : blink);
    try {
      await steps(stepped(app));
      // An outside host the app tried to reach, and no one said it may, fails the story.
      expect(phone().refused).toEqual([]);
    } finally {
      await app.stop();
    }
  });
};

/**
 * A story about what only Android has or does: run there, skipped as an iPhone, with why (its
 * own step "I am on Android", or `androidOnly` in app/iphone.json).
 */
story.onAndroid = (
  name: string,
  why: string,
  steps: Steps,
  build: Phone['build'] = 'debug',
): void => {
  if (jest.requireActual('react-native').Platform.OS === 'android') story(name, steps, build);
  else it.skip(`${name} [Android only: ${why}]`, () => {});
};

/** A story about what only an iPhone does ("I am on an iPhone"): run there, skipped on Android. */
story.onIphone = (
  name: string,
  why: string,
  steps: Steps,
  build: Phone['build'] = 'debug',
): void => {
  if (jest.requireActual('react-native').Platform.OS === 'ios') story(name, steps, build);
  else it.skip(`${name} [iPhone only: ${why}]`, () => {});
};

/**
 * A story about the app as a store ships it (its plan needs what app/builds.json lists for a
 * release build): the same steps on the same phone, with a release build installed in place
 * of the debug build every other story runs on, as the Maestro flows do.
 */
story.onReleaseBuild = Object.assign(
  (name: string, steps: Steps): void => story(name, steps, 'release'),
  {
    onAndroid: (name: string, why: string, steps: Steps): void =>
      story.onAndroid(name, why, steps, 'release'),
    onIphone: (name: string, why: string, steps: Steps): void =>
      story.onIphone(name, why, steps, 'release'),
  },
);

/**
 * A story that needs what only a physical phone has, and that app/hardware.json does not say how
 * this phone is to have it: skipped, with why.
 */
story.needsPhone = (name: string, why: string): void => {
  it.skip(`${name} [needs a physical phone: ${why}]`, () => {});
};

/**
 * A story story-contract holds as blocked: it needs a backend or credentials that neither the
 * setup the stories run on (`contract.available`) nor this adapter (app/builds.json) has.
 * Skipped, with what it needs, as `story-contract run` leaves it out.
 */
story.blocked = (name: string, why: string): void => {
  it.skip(`${name} [blocked: ${why}]`, () => {});
};
