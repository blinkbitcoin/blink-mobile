import { randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FixtureParams } from '../../../tools/story-contract/src/dsl/index.mts';
import { accountFixture } from './account.mts';
import type { Backend } from './backend.mts';
import { devSwitchFixture } from './dev-switch.mts';
import { type Exec, localBackend } from './local-backend.mts';
import { userFixture } from './people.mts';

/*
 * Blink's fixtures, as `story-contract fixtures` serves them (contract.fixtures): what each
 * name a step library's `runFixture` uses does on the local backend. The service is started
 * by `pnpm stories:fixtures` next to `make backend-up`, which give it the environment below.
 */

export type FixtureEnv = Readonly<Record<string, string | undefined>>;

/** `account` and the fixtures still to come, each failing the flow with what is missing. */
export const blinkFixtures = (backend: Backend, pause: () => Promise<void>) => {
  const notYet = (name: string, why: string) => async (params: FixtureParams) => {
    throw new Error(`${name} ${JSON.stringify(params)}: not available yet (${why})`);
  };
  // An El Salvador mobile number, as the app's local-backend login picks that country.
  const newNationalNumber = () => `7${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  return {
    account: accountFixture({ backend, newNationalNumber, pause }),
    user: userFixture({ backend, newNationalNumber }),
    card: notYet('card', 'the local backend runs no card service'),
    'api-key': notYet('api-key', 'no fixture for API keys yet'),
    'dev-switch': devSwitchFixture,
  };
};

const required = (env: FixtureEnv, name: string): string =>
  env[name] || fail(`${name} is not set: start the fixtures with pnpm stories:fixtures`);

function fail(message: string): never {
  throw new Error(message);
}

/** Between two looks at a balance a payment is settling into. */
export const settlePause = (): Promise<void> => sleep(500);

/** The fixtures against the backend the environment names. */
export const fixturesFromEnv = (env: FixtureEnv, exec: Exec, fetch: typeof globalThis.fetch) =>
  blinkFixtures(
    localBackend({
      gateway: `http://localhost:${required(env, 'MOCK_API_PORT')}`,
      project: required(env, 'COMPOSE_PROJECT_NAME'),
      fetch,
      exec,
    }),
    settlePause,
  );
