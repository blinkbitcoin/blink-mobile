import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blinkFixtures, fixturesFromEnv, settlePause } from './fixtures.mts';

const NAMES = ['account', 'user', 'card', 'api-key', 'dev-switch'];

const noBackend = {
  graphql: async () => ({ userLogin: { authToken: 't', errors: [] } }),
  admin: async () => ({}),
  payInvoice: async () => {},
  releaseUsername: async () => {},
  createDeviceAccount: async () => '',
  enableQuizRewards: async () => {},
  completeAllQuizzes: async () => {},
};

describe('blinkFixtures', () => {
  it('serves the account, and fails the fixtures still to come with why', async () => {
    const fixtures = blinkFixtures(noBackend, async () => {});
    assert.deepEqual(Object.keys(fixtures), NAMES);
    const account = await fixtures.account({ kind: 'custodial' });
    assert.match(account.phone ?? '', /^\+5037\d{7}$/);
    assert.deepEqual(await fixtures['dev-switch']({ name: 'non-custodial', on: 'false' }), {
      link: 'blink://dev-switch?nonCustodialEnabled=off',
    });
    await assert.rejects(
      fixtures.card({ status: 'frozen' }),
      /card \{"status":"frozen"\}: not available yet \(the local backend runs no card service\)/,
    );
  });
});

describe('fixturesFromEnv', () => {
  const exec = async () => '';
  const fetch = globalThis.fetch;

  it('needs the backend port and compose project from the environment', () => {
    assert.throws(() => fixturesFromEnv({}, exec, fetch), /MOCK_API_PORT is not set/);
    assert.throws(
      () => fixturesFromEnv({ MOCK_API_PORT: '9' }, exec, fetch),
      /COMPOSE_PROJECT_NAME is not set: start the fixtures with pnpm stories:fixtures/,
    );
  });

  it('pauses half a second between looks at a settling balance', async () => {
    const start = performance.now();
    await settlePause();
    assert.ok(performance.now() - start >= 490);
  });

  it('builds the fixtures against that backend', () => {
    const fixtures = fixturesFromEnv(
      { MOCK_API_PORT: '9', COMPOSE_PROJECT_NAME: 'p' },
      exec,
      fetch,
    );
    assert.deepEqual(Object.keys(fixtures), NAMES);
  });
});
