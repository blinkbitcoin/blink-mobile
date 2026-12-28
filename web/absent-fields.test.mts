import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answerForAbsent } from './absent-fields.mts';

const ABSENT = ['cardHolder', 'welcomeProfile'];
const NOT_SEEN = {
  errors: [
    { message: 'PersistedQueryNotFound', extensions: { code: 'PERSISTED_QUERY_NOT_FOUND' } },
  ],
};
const persisted = (sha256Hash: string, query?: string) =>
  JSON.stringify({ query, extensions: { persistedQuery: { sha256Hash } } });
const refused = (...fields: string[]) => ({
  data: null,
  errors: fields.map((field) => ({
    message: `The backend under test has no field "${field}"`,
    extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
  })),
});

describe('a request that names an absent field', () => {
  it('is refused as a GraphQL error, naming each such field', () => {
    const query = '{ me { cardHolder { id } welcomeProfile { id } } }';
    assert.deepEqual(answerForAbsent(JSON.stringify({ query }), ABSENT), refused(...ABSENT));
  });

  it('is asked for in full every time the app sends its hash alone', () => {
    assert.deepEqual(answerForAbsent(persisted('absent'), ABSENT), NOT_SEEN);
    const inFull = answerForAbsent(persisted('absent', '{ cardHolder }'), ABSENT);
    assert.deepEqual(inFull, refused('cardHolder'));
    assert.deepEqual(answerForAbsent(persisted('absent'), ABSENT), NOT_SEEN);
  });
});

describe('a request the backend can answer', () => {
  it('goes through, also when a name only starts like an absent field’s', () => {
    assert.equal(answerForAbsent(JSON.stringify({ query: '{ me { id } }' }), ABSENT), null);
    assert.equal(answerForAbsent(JSON.stringify({ query: '{ cardHolders }' }), ABSENT), null);
  });

  it('goes through by its hash alone, once the app sent it in full', () => {
    assert.deepEqual(answerForAbsent(persisted('known'), ABSENT), NOT_SEEN);
    assert.equal(answerForAbsent(persisted('known', '{ me }'), ABSENT), null);
    assert.equal(answerForAbsent(persisted('known'), ABSENT), null);
  });
});

describe('what is no GraphQL request', () => {
  for (const body of [undefined, new Uint8Array(1), 'plain', 'null', '{}'])
    it(`goes through: ${JSON.stringify(body)}`, () => {
      assert.equal(answerForAbsent(body, ABSENT), null);
    });

  it('is not looked at when the backend has every field', () => {
    assert.equal(answerForAbsent(persisted('any'), []), null);
  });
});
