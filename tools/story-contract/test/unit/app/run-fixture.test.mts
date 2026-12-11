import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fixtureHandlersOf,
  parseFixtureRequest,
  runFixture,
} from '../../../src/app/run-fixture.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const refused = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'fixture' &&
  error.message.includes(fragment);

describe('parseFixtureRequest', () => {
  it('reads a name and text parameters, which default to none', () => {
    assert.deepEqual(parseFixtureRequest({ name: 'account', params: { kind: 'custodial' } }), {
      name: 'account',
      params: { kind: 'custodial' },
    });
    assert.deepEqual(parseFixtureRequest({ name: 'account' }), { name: 'account', params: {} });
  });

  it('refuses a request without a name, or with parameters that are not text', () => {
    for (const body of [null, {}, { name: '' }, { name: 3 }])
      assert.throws(() => parseFixtureRequest(body), refused('names its fixture'));
    for (const params of [null, [], 'x', { level: 1 }])
      assert.throws(
        () => parseFixtureRequest({ name: 'account', params }),
        refused('params must map names to text'),
      );
  });
});

describe('runFixture', () => {
  const handlers = { account: async (params: object) => ({ seen: params }) };

  it('runs the named fixture with the parameters', async () => {
    assert.deepEqual(await runFixture(handlers, { name: 'account', params: { kind: 'x' } }), {
      seen: { kind: 'x' },
    });
  });

  it('refuses a fixture the consumer does not have, listing those it does', async () => {
    await assert.rejects(
      runFixture(handlers, { name: 'toString', params: {} }),
      refused('no fixture "toString" (the fixtures: account)'),
    );
    await assert.rejects(
      runFixture({}, { name: 'x', params: {} }),
      refused('(the fixtures: none)'),
    );
  });
});

describe('fixtureHandlersOf', () => {
  it('takes an object of functions', () => {
    const handlers = { account: async () => ({}) };
    assert.equal(fixtureHandlersOf('f.mts', handlers), handlers);
  });

  it('refuses anything else, naming the module', () => {
    for (const raw of [undefined, null, {}, { account: 'x' }])
      assert.throws(
        () => fixtureHandlersOf('f.mts', raw),
        (error: unknown) =>
          error instanceof StoryContractError &&
          error.code === 'config' &&
          error.message.startsWith('f.mts must export'),
      );
  });
});
