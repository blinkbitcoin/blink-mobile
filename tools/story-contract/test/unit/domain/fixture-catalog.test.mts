import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  describeFixtures,
  fixtureProblems,
  parseFixtureCatalog,
} from '../../../src/domain/fixture-catalog.mts';
import { a11y, runFixture, setSwitch, tap, text } from '../../../src/dsl/index.mts';

const CATALOG = parseFixtureCatalog(
  {
    account: {
      description: 'A fresh account.',
      params: { kind: 'custodial | non-custodial', bitcoinSats: 'sats to pay in' },
    },
    user: { description: 'Another user.' },
  },
  'catalog.mts',
);

const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

describe('fixture catalog', () => {
  it('reads each fixture, what it does and its parameters', () => {
    assert.deepEqual([...CATALOG.keys()], ['account', 'user']);
    assert.deepEqual([...(CATALOG.get('user')?.params.keys() ?? [])], []);
    assert.equal(
      describeFixtures(CATALOG),
      [
        '- account: A fresh account.',
        '  - kind: custodial | non-custodial',
        '  - bitcoinSats: sats to pay in',
        '- user: Another user.',
      ].join('\n'),
    );
  });

  it('names each fixture and parameter the actions ask for that it lacks, once', () => {
    assert.deepEqual(
      fixtureProblems(
        [
          runFixture('account', { kind: 'custodial', bitcoinSats: '5' }),
          tap(text('Send')),
          runFixture('account', { backup: 'done' }),
          runFixture('account', { backup: 'done' }),
          setSwitch(a11y('PIN code'), true, [runFixture('card', {})]),
          setSwitch(a11y('Biometric'), false),
        ],
        CATALOG,
      ),
      [
        'account takes no "backup" (it takes kind, bitcoinSats)',
        'no fixture "card" (there are account, user)',
      ],
    );
  });

  it('refuses a catalog not shaped as one', () => {
    assert.throws(() => parseFixtureCatalog([], 'c.mts'), failsWith('c.mts must export'));
    assert.throws(() => parseFixtureCatalog({ a: 1 }, 'c.mts'), failsWith('c.mts: a must be'));
    assert.throws(
      () => parseFixtureCatalog({ a: { description: 'A.', params: [] } }, 'c.mts'),
      failsWith('a.params must be an object'),
    );
    assert.throws(
      () => parseFixtureCatalog({ a: { description: '', params: {} } }, 'c.mts'),
      failsWith('a.description must be a description'),
    );
    assert.throws(
      () => parseFixtureCatalog({ a: { description: 'A.', params: { k: 1 } } }, 'c.mts'),
      failsWith('a.params.k must be a description'),
    );
  });
});
