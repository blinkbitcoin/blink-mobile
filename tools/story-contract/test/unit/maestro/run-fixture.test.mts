import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import vm from 'node:vm';

/*
 * The fixture script runs in Maestro's JavaScript engine, not Node: it is run here in a bare
 * context with the globals Maestro gives it (the flow's env, `http`, `output`).
 */

const SCRIPT = await readFile(new URL('../../../maestro/run-fixture.js', import.meta.url), 'utf8');

type Response = { readonly status: number; readonly body: string };

const run = (env: Record<string, string>, response: Response) => {
  const calls: { url: string; options: { headers: object; body: string } }[] = [];
  const output: Record<string, unknown> = {};
  const http = {
    post: (url: string, options: { headers: object; body: string }) => {
      calls.push({ url, options });
      return response;
    },
  };
  vm.runInNewContext(SCRIPT, { ...env, http, output, JSON, Error });
  return { calls, output };
};

const ENV = { FIXTURE: 'account', FIXTURE_PARAMS: '{"kind":"custodial"}' };

describe('maestro/run-fixture.js', () => {
  it('posts the fixture to the service and keeps its answer as output', () => {
    const { calls, output } = run(
      { ...ENV, STORY_FIXTURES_URL: 'http://127.0.0.1:9' },
      { status: 200, body: '{"phone":"+50370000001"}' },
    );
    assert.equal(calls[0]?.url, 'http://127.0.0.1:9/fixture');
    // From the script's own realm: compared as JSON.
    assert.equal(JSON.stringify(calls[0]?.options.headers), '{"Content-Type":"application/json"}');
    assert.deepEqual(JSON.parse(calls[0]?.options.body ?? ''), {
      name: 'account',
      params: { kind: 'custodial' },
    });
    assert.equal(JSON.stringify(output), '{"account":{"phone":"+50370000001"}}');
  });

  it('calls the default port when the flow is given no service, or an empty one', () => {
    for (const env of [ENV, { ...ENV, STORY_FIXTURES_URL: '' }])
      assert.equal(
        run(env, { status: 200, body: '{}' }).calls[0]?.url,
        'http://127.0.0.1:4010/fixture',
      );
  });

  it('fails the flow, naming the fixture and the service’s error', () => {
    assert.throws(
      () => run(ENV, { status: 500, body: '{"error":"backend down"}' }),
      /story fixture "account" failed \(500\): \{"error":"backend down"\}/,
    );
  });
});
