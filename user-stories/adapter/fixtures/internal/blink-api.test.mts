import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Backend, Variables } from './backend.mts';
import { login, payload, setUsername } from './blink-api.mts';

/** The public API with one answer, and what it was asked. */
const api = (answer: unknown) => {
  const asked: { token: string | null; query: string; variables: Variables | undefined }[] = [];
  const backend = {
    graphql: async (token: string | null, query: string, variables?: Variables) => {
      asked.push({ token, query, variables });
      return answer;
    },
  } as Partial<Backend> as Backend;
  return { backend, asked };
};

describe('payload', () => {
  it("is the mutation's own answer", () => {
    assert.deepEqual(payload({ pay: { status: 'ok', errors: [] } }, 'pay'), {
      status: 'ok',
      errors: [],
    });
    assert.deepEqual(payload({ pay: { status: 'ok' } }, 'pay'), { status: 'ok' });
  });

  it('fails with every error the mutation reports', () => {
    const errors = [{ message: 'too much' }, { message: 'too late' }];
    assert.throws(() => payload({ pay: { errors } }, 'pay'), /^Error: pay: too much; too late$/);
  });

  it('fails when there is no answer to it', () => {
    assert.throws(() => payload({}, 'pay'), /^Error: pay: no answer$/);
  });
});

describe('login', () => {
  it("logs a phone in with the local backend's code, as nobody yet", async () => {
    const { backend, asked } = api({ userLogin: { authToken: 'token-1', errors: [] } });
    assert.equal(await login(backend, '+50370001234'), 'token-1');
    assert.equal(asked[0]?.token, null);
    assert.match(asked[0]?.query ?? '', /userLogin/);
    assert.deepEqual(asked[0]?.variables, { input: { phone: '+50370001234', code: '000000' } });
  });

  it('fails when the backend refuses the login', async () => {
    const { backend } = api({ userLogin: { errors: [{ message: 'too many attempts' }] } });
    await assert.rejects(login(backend, '+50370001234'), /userLogin: too many attempts/);
  });
});

describe('setUsername', () => {
  it('names the user the token is for', async () => {
    const { backend, asked } = api({ userUpdateUsername: { errors: [] } });
    await setUsername(backend, 'token-1', 'maria');
    assert.equal(asked[0]?.token, 'token-1');
    assert.deepEqual(asked[0]?.variables, { input: { username: 'maria' } });
  });

  it('fails when the name is taken', async () => {
    const { backend } = api({ userUpdateUsername: { errors: [{ message: 'not available' }] } });
    await assert.rejects(setUsername(backend, 't', 'maria'), /userUpdateUsername: not available/);
  });
});
