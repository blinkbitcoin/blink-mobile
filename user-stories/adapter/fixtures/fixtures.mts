import { randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import { type Network, proxyNetwork, startProxy } from '@blinkbitcoin/story-contract/network';
import { btcMap } from '../network/btcmap.mts';
import { accountFixture } from './account.mts';
import { devSwitchFixture } from './dev-switch.mts';
import type { Backend } from './internal/backend.mts';
import { type Exec, localBackend } from './local-backend.mts';
import { faultsFromStart, networkFaultFixture } from './network-fault.mts';
import { userFixture } from './people.mts';

/*
 * Blink's fixtures, as `story-contract fixtures` serves them (contract.fixtures): what each
 * name a step library's `runFixture` uses does on the local backend. The service is started
 * by `pnpm stories:fixtures` next to `make backend-up`, which give it the environment below.
 */

export type FixtureEnv = Readonly<Record<string, string | undefined>>;

/**
 * `account` and the fixtures still to come, each failing the flow with what is missing.
 * `network` is where a network fault takes effect: the story proxy, or null without one.
 */
export const blinkFixtures = (
  backend: Backend,
  pause: () => Promise<void>,
  network: Network | null = null,
) => {
  const notYet = (name: string, why: string) => async (params: FixtureParams) => {
    throw new Error(`${name} ${JSON.stringify(params)}: not available yet (${why})`);
  };
  // An El Salvador mobile number, as the app's local-backend login picks that country.
  const newNationalNumber = () => `7${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  const account = accountFixture({ backend, newNationalNumber, pause, now: Date.now });
  return {
    // Every flow starts with its account, so here the network is made whole again (a fault
    // the flow before left on would fail this one's login), but for the faults this account
    // is to start with.
    account: ({ faults, ...params }: FixtureParams) => {
      faultsFromStart(network, faults);
      return account(params);
    },
    user: userFixture({ backend, newNationalNumber }),
    card: notYet('card', 'the local backend runs no card service'),
    'api-key': notYet('api-key', 'no fixture for API keys yet'),
    'dev-switch': devSwitchFixture,
    'network-fault': networkFaultFixture(network),
  };
};

const required = (env: FixtureEnv, name: string): string =>
  env[name] || fail(`${name} is not set: start the fixtures with pnpm stories:fixtures`);

function fail(message: string): never {
  throw new Error(message);
}

/** Between two looks at a balance a payment is settling into. */
export const settlePause = (): Promise<void> => sleep(500);

/**
 * The fixtures against the backend the environment names. With STORY_PROXY_PORT set, the
 * story proxy listens there in front of that backend (story-contract's own): an app on an
 * emulator is sent to it in place of the backend, which is what lets a story break the
 * network. The proxy also plays BTC Map, under /btcmap (network/btcmap.mts). A port that is
 * taken ends the service with the reason.
 */
export const fixturesFromEnv = (
  env: FixtureEnv,
  exec: Exec,
  fetch: typeof globalThis.fetch,
  proxyAt: typeof startProxy = startProxy,
) => {
  const backendPort = required(env, 'MOCK_API_PORT');
  const backend = localBackend({
    gateway: `http://localhost:${backendPort}`,
    project: required(env, 'COMPOSE_PROJECT_NAME'),
    fetch,
    exec,
  });
  const proxy = env.STORY_PROXY_PORT
    ? proxyAt(
        Number(env.STORY_PROXY_PORT),
        { host: '127.0.0.1', port: Number(backendPort) },
        btcMap,
      )
    : null;
  return blinkFixtures(backend, settlePause, proxy && proxyNetwork(proxy));
};
