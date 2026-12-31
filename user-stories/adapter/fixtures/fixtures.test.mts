import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { proxyNetwork } from '@blinkbitcoin/story-contract/network';
import { blinkFixtures, fixturesFromEnv, settlePause } from './fixtures.mts';

const NAMES = ['account', 'user', 'card', 'api-key', 'dev-switch', 'network-fault'];

const noBackend = {
  graphql: async () => ({ userLogin: { authToken: 't', errors: [] } }),
  admin: async () => ({}),
  payInvoice: async () => {},
  releaseUsername: async () => {},
  startLoginCountOver: async () => {},
  createDeviceAccount: async () => '',
  enableQuizRewards: async () => {},
  completeQuizPayer: async () => '',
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

describe('blinkFixtures, with a story proxy', () => {
  it('turns a network fault on there, and the next account makes the network whole again', async () => {
    const network = proxyNetwork({ rules: () => {}, quiet: async () => {} });
    const fixtures = blinkFixtures(noBackend, async () => {}, network);
    assert.deepEqual(await fixtures['network-fault']({ name: 'backend-down', on: 'true' }), {
      on: 'backend-down',
    });
    assert.deepEqual(network.on(), ['backend-down']);
    await fixtures.account({ kind: 'custodial' });
    assert.deepEqual(network.on(), []);
  });

  it('starts an account with the faults it asks for on before its login', async () => {
    const order: string[] = [];
    const network = proxyNetwork({
      rules: (next) => void order.push(`rules ${next.length}`),
      quiet: async () => void order.push('quiet'),
    });
    const backend = {
      ...noBackend,
      graphql: async () => {
        order.push('login');
        return { userLogin: { authToken: 't', errors: [] } };
      },
    };
    const fixtures = blinkFixtures(backend, async () => {}, network);
    await fixtures.account({ kind: 'custodial', faults: 'currency-list' });
    assert.deepEqual(network.on(), ['currency-list']);
    assert.deepEqual(order.slice(0, 2), ['rules 1', 'login']);
  });

  it('fails a network fault without one, with what to start', async () => {
    const fixtures = blinkFixtures(noBackend, async () => {});
    await assert.rejects(
      fixtures['network-fault']({ name: 'backend-down', on: 'true' }),
      /no story proxy is running/,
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

  it('puts the story proxy in front of that backend when given a port for it', async () => {
    const started: unknown[] = [];
    const rules: unknown[] = [];
    const fixtures = fixturesFromEnv(
      { MOCK_API_PORT: '9', COMPOSE_PROJECT_NAME: 'p', STORY_PROXY_PORT: '12' },
      exec,
      fetch,
      (port, upstream, plays) => {
        started.push([port, upstream]);
        assert.equal(plays?.('/btcmap/v4/places')?.status, 200);
        return {
          ready: Promise.resolve(port),
          rules: (next) => void rules.push(next),
          quiet: async () => {},
          close: async () => {},
        };
      },
    );
    assert.deepEqual(started, [[12, { host: '127.0.0.1', port: 9 }]]);
    await fixtures['network-fault']({ name: 'backend-down', on: 'true' });
    assert.deepEqual(rules, [[{ effect: 'refuse' }]]);
  });
});
