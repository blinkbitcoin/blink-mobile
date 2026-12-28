/* What the phone's network answers for a field the backend under test does not have. */
import { answerForAbsent } from './absent-fields';

const ABSENT = ['cardHolder', 'welcomeProfile'];
const NOT_SEEN = [
  { message: 'PersistedQueryNotFound', extensions: { code: 'PERSISTED_QUERY_NOT_FOUND' } },
];
const persisted = (sha256Hash: string, query?: string) =>
  JSON.stringify({ query, extensions: { persistedQuery: { sha256Hash } } });

describe('a request that names an absent field', () => {
  it('is refused as a GraphQL error, naming each such field', () => {
    const query = '{ me { cardHolder { id } welcomeProfile { id } } }';
    expect(answerForAbsent(JSON.stringify({ query }), ABSENT)).toEqual({
      data: null,
      errors: ABSENT.map((field) => ({
        message: `The backend under test has no field "${field}"`,
        extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
      })),
    });
  });

  it('is asked for in full every time the app sends its hash alone', () => {
    expect(answerForAbsent(persisted('absent-1'), ABSENT)).toEqual({ errors: NOT_SEEN });
    expect(answerForAbsent(persisted('absent-1', '{ cardHolder }'), ABSENT)).toMatchObject({
      data: null,
    });
    expect(answerForAbsent(persisted('absent-1'), ABSENT)).toEqual({ errors: NOT_SEEN });
  });
});

describe('a request the backend can answer', () => {
  it('goes through', () => {
    expect(answerForAbsent(JSON.stringify({ query: '{ me { id } }' }), ABSENT)).toBeNull();
  });

  it('goes through when a name only starts like an absent field’s', () => {
    expect(answerForAbsent(JSON.stringify({ query: '{ cardHolders }' }), ABSENT)).toBeNull();
  });

  it('goes through by its hash alone, once the app sent it in full', () => {
    expect(answerForAbsent(persisted('known-1'), ABSENT)).toEqual({ errors: NOT_SEEN });
    expect(answerForAbsent(persisted('known-1', '{ me }'), ABSENT)).toBeNull();
    expect(answerForAbsent(persisted('known-1'), ABSENT)).toBeNull();
  });
});

describe('what is no GraphQL request', () => {
  it.each([
    ['no body', undefined],
    ['a body that is not text', new Uint8Array(1)],
    ['text that is not JSON', 'plain'],
    ['JSON that holds nothing', 'null'],
    ['JSON with neither a query nor a hash', '{}'],
  ])('goes through: %s', (_what, body) => {
    expect(answerForAbsent(body, ABSENT)).toBeNull();
  });

  it('is not looked at when the backend has every field', () => {
    expect(answerForAbsent(persisted('any'), [])).toBeNull();
  });
});
