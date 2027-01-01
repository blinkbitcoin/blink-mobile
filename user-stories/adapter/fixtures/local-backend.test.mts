import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type Exec, localBackend } from './local-backend.mts';

type Sent = { readonly url: string; readonly init: RequestInit };

const jsonResponse = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const fakeFetch = (responses: Response[]) => {
  const sent: Sent[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return responses.shift() ?? jsonResponse({ data: {} });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, sent };
};

const hydraExec = (runs: string[][], failures = 0): Exec => {
  let left = failures;
  return async (file, args) => {
    runs.push([file, ...args]);
    if (args.includes('create')) {
      if (left-- > 0) throw new Error('hydra down');
      return JSON.stringify({ client_id: 'id-1', client_secret: 'secret-1' });
    }
    if (args.includes('perform')) return JSON.stringify({ access_token: 'admin-token' });
    return '{"status":"SUCCEEDED"}';
  };
};

const OPTIONS = { gateway: 'http://localhost:9', project: 'stack' };

describe('localBackend', () => {
  it('sends GraphQL to the gateway, as the user or logged out', async () => {
    const { fetch, sent } = fakeFetch([
      jsonResponse({ data: { a: 1 } }),
      jsonResponse({ data: {} }),
    ]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec([]) });
    assert.deepEqual(await backend.graphql('t', 'query { a }', { x: 1 }), { a: 1 });
    await backend.graphql(null, 'query { b }');
    assert.equal(sent[0]?.url, 'http://localhost:9/graphql');
    assert.deepEqual(sent[0]?.init.headers, {
      'content-type': 'application/json',
      authorization: 'Bearer t',
    });
    assert.deepEqual(JSON.parse(String(sent[0]?.init.body)), {
      query: 'query { a }',
      variables: { x: 1 },
    });
    assert.deepEqual(sent[1]?.init.headers, { 'content-type': 'application/json' });
    assert.deepEqual(JSON.parse(String(sent[1]?.init.body)).variables, {});
  });

  it('fails with the errors GraphQL reports, the HTTP status, or no data', async () => {
    const { fetch } = fakeFetch([
      jsonResponse({ errors: [{ message: 'nope' }, { message: 'never' }] }),
      jsonResponse('not json', 502),
      jsonResponse({}),
    ]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec([]) });
    await assert.rejects(backend.graphql(null, 'q'), /^Error: GraphQL: nope; never$/);
    await assert.rejects(backend.graphql(null, 'q'), /^Error: GraphQL: HTTP 502$/);
    await assert.rejects(backend.graphql(null, 'q'), /^Error: GraphQL: HTTP 200$/);
  });

  it('takes an admin token from the stack’s Hydra once, with only the rights it uses', async () => {
    const runs: string[][] = [];
    const { fetch, sent } = fakeFetch([]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec(runs) });
    await backend.admin('query { a }', { phone: '+1' });
    await backend.admin('query { b }');
    assert.equal(runs.length, 2);
    assert.deepEqual(runs[0]?.slice(0, 5), ['docker', 'exec', 'stack-hydra-1', 'hydra', 'create']);
    assert.ok(runs[0]?.includes('VIEW_ACCOUNTS CHANGELEVEL_ACCOUNT DELETE_ACCOUNTS'));
    assert.ok(runs[1]?.includes('secret-1'));
    assert.equal(sent[0]?.url, 'http://localhost:9/admin/graphql');
    const headers = (sent[1]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers['oauth2-token'], 'admin-token');
    assert.deepEqual(JSON.parse(String(sent[1]?.init.body)).variables, {});
  });

  it('takes a new admin token when the one it has expired, and asks once more', async () => {
    const runs: string[][] = [];
    const { fetch, sent } = fakeFetch([
      jsonResponse({}, 401),
      jsonResponse({ data: { a: 1 } }),
      jsonResponse({}, 401),
      jsonResponse({}, 401),
    ]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec(runs) });
    assert.deepEqual(await backend.admin('q'), { a: 1 });
    assert.equal(sent.length, 2);
    // Hydra is asked twice: for the first token, and for the one after it expired.
    assert.equal(runs.filter((run) => run.includes('perform')).length, 2);
    await assert.rejects(backend.admin('q'), /^Error: admin GraphQL: HTTP 401$/);
  });

  it('asks Hydra again after a failed attempt, and fails on an answer without a field', async () => {
    const runs: string[][] = [];
    const { fetch } = fakeFetch([]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec(runs, 1) });
    await assert.rejects(backend.admin('q'), /hydra down/);
    await backend.admin('q');
    assert.equal(runs.length, 3);
    const empty = localBackend({ ...OPTIONS, fetch, exec: async () => '{}' });
    await assert.rejects(empty.admin('q'), /hydra answered no client_id/);
  });

  it('clears a closed account’s username in the database, for that account alone', async () => {
    const runs: string[][] = [];
    const exec: Exec = async (file, args) => {
      runs.push([file, ...args]);
      return JSON.stringify({ modifiedCount: runs.length === 1 ? 1 : 0 });
    };
    const backend = localBackend({ ...OPTIONS, ...fakeFetch([]), exec });
    const id = '975b6716-9eb7-487b-a199-472ca36ac4fa';
    await backend.releaseUsername(id);
    assert.deepEqual(runs[0]?.slice(0, 5), [
      'docker',
      'exec',
      'stack-mongodb-1',
      'mongosh',
      '--quiet',
    ]);
    assert.match(
      String(runs[0]?.at(-1)),
      new RegExp(`"id":"${id}","username":\\{"\\$exists":true\\}`),
    );
    await assert.rejects(backend.releaseUsername(id), /had no username to release/);
    await assert.rejects(
      backend.releaseUsername('x"});db.dropDatabase();({"'),
      /is not an account id/,
    );
    assert.equal(runs.length, 2);
  });

  it('pays an invoice from the outside node', async () => {
    const runs: string[][] = [];
    const backend = localBackend({ ...OPTIONS, ...fakeFetch([]), exec: hydraExec(runs) });
    await backend.payInvoice('lnbcrt1');
    assert.deepEqual(runs[0]?.slice(0, 4), ['docker', 'exec', 'stack-lnd-outside-1-1', 'lncli']);
    assert.deepEqual(runs[0]?.slice(-4), ['payinvoice', '--force', '--pay_req', 'lnbcrt1']);
  });

  it('creates a Level 0 device account with a signed dev App Check JWT', async () => {
    const { fetch, sent } = fakeFetch([
      jsonResponse({ result: 'device-session-token' }),
      jsonResponse({ error: 'unauthorized' }, 401),
      jsonResponse('not json', 502),
      jsonResponse({}),
    ]);
    const backend = localBackend({ ...OPTIONS, fetch, exec: hydraExec([]) });
    assert.equal(await backend.createDeviceAccount(), 'device-session-token');
    assert.equal(sent[0]?.url, 'http://localhost:9/auth/create/device-account');
    const headers = sent[0]?.init.headers as Record<string, string>;
    assert.match(headers.Authorization ?? '', /^Basic /);
    assert.equal((headers.Appcheck ?? '').split('.').length, 3);
    // The backend refuses a token from the future, and its clock may be a little behind.
    const body = Buffer.from((headers.Appcheck ?? '').split('.')[1] ?? '', 'base64url');
    const { iat, exp } = JSON.parse(String(body)) as { iat: number; exp: number };
    const now = Date.now() / 1000;
    assert.ok(iat < now - 5, `issued ${now - iat} s ago`);
    assert.ok(exp > now + 60, `good for ${exp - now} s`);
    await assert.rejects(backend.createDeviceAccount(), /createDeviceAccount: HTTP 401/);
    await assert.rejects(backend.createDeviceAccount(), /createDeviceAccount: HTTP 502/);
    await assert.rejects(backend.createDeviceAccount(), /createDeviceAccount: HTTP 200/);
  });

  it("starts this computer's login counts over in Redis, and no other count", async () => {
    const runs: string[][] = [];
    const exec: Exec = async (file, args) => {
      runs.push([file, ...args]);
      return '';
    };
    await localBackend({ ...OPTIONS, ...fakeFetch([]), exec }).startLoginCountOver();
    assert.equal(runs.length, 2);
    assert.deepEqual(runs[0]?.slice(0, 5), [
      'docker',
      'exec',
      'stack-redis-1',
      'redis-cli',
      'EVAL',
    ]);
    assert.deepEqual(
      runs.map((run) => run.slice(6)),
      [
        ['0', 'login_attempt_ip:*'],
        ['0', 'request_code_attempt_id:*'],
      ],
    );
  });

  it('marks a custodial phone user eligible for quiz rewards in MongoDB', async () => {
    const runs: string[][] = [];
    const exec: Exec = async (file, args) => {
      runs.push([file, ...args]);
      return '';
    };
    const backend = localBackend({ ...OPTIONS, ...fakeFetch([]), exec });
    await backend.enableQuizRewards('+50370001234');
    assert.deepEqual(runs[0]?.slice(0, 5), [
      'docker',
      'exec',
      'stack-mongodb-1',
      'mongosh',
      '--quiet',
    ]);
    assert.match(String(runs[0]?.at(-1)), /\+50370001234/);
    // Every test account claims from this one computer, whose count the backend limits.
    assert.deepEqual(runs[1]?.slice(0, 5), [
      'docker',
      'exec',
      'stack-redis-1',
      'redis-cli',
      'EVAL',
    ]);
    assert.deepEqual(runs[1]?.slice(6), ['0', 'add_quiz_attempt_ip:*']);
    await assert.rejects(backend.enableQuizRewards('bad-phone'), /is not an E\.164 phone number/);
    await backend.completeAllQuizzes('+50370001234');
    assert.match(String(runs[2]?.at(-1)), /db\.quizzes\.insertMany/);
    await assert.rejects(backend.completeAllQuizzes('bad-phone'), /is not an E\.164 phone number/);
  });

  it('completes the account that pays the quiz rewards, and answers its Bitcoin wallet', async () => {
    const runs: string[][] = [];
    const answers = ['4d6e006f-bf0f-4324-9d22-e5d7a4a73603\n', 'undefined\n'];
    const exec: Exec = async (file, args) => {
      runs.push([file, ...args]);
      return String(answers.shift());
    };
    const backend = localBackend({ ...OPTIONS, ...fakeFetch([]), exec });
    assert.equal(await backend.completeQuizPayer(), '4d6e006f-bf0f-4324-9d22-e5d7a4a73603');
    assert.equal(runs[0]?.[2], 'stack-mongodb-1');
    const script = String(runs[0]?.at(-1));
    assert.match(script, /role: 'funder'/);
    assert.match(script, /status: 'active'/);
    assert.match(script, /currency: 'USD', type: 'checking'/);
    await assert.rejects(backend.completeQuizPayer(), /"undefined" is not a wallet id/);
  });
});
