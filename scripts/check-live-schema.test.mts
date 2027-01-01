import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSchema, introspectionFromSchema, parse, separateOperations } from 'graphql';
import { main } from './check-live-schema.mts';

const SCRIPT = fileURLToPath(new URL('./check-live-schema.mts', import.meta.url));
const ROOT = path.join(path.dirname(SCRIPT), '..');
const URL_ = 'https://api.example.com/graphql';

const REQUESTS = `
query me { me { id } }
query card { card { ...CardParts } }
fragment CardParts on Card { id lastFour }
`;
const WITHOUT_CARD = 'type Query { me: User } type User { id: ID! }';
const WITH_CARD = `${WITHOUT_CARD} extend type Query { card: Card } type Card { id: ID! lastFour: String }`;

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const serving = (sdl: string) => () =>
  Promise.resolve(answer({ data: introspectionFromSchema(buildSchema(sdl)) }));

let dir: string;
const write = (name: string, text: string) => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, text);
  return file;
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-schema-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true }));

const check = async (fetchFn: typeof fetch, unsupported?: Record<string, string>) => {
  const lines: string[] = [];
  const requests = write('requests.gql', REQUESTS);
  const list = unsupported
    ? ['--unsupported', write('unsupported.json', JSON.stringify(unsupported))]
    : [];
  const code = await main([URL_, '--requests', requests, ...list], {
    fetch: fetchFn,
    log: (line) => lines.push(line),
    wait: () => Promise.resolve(),
  });
  return { code, output: lines.join('\n') };
};

describe('check-live-schema', () => {
  it('passes when the backend supports every request', async () => {
    const { code, output } = await check(serving(WITH_CARD));
    assert.equal(code, 0);
    assert.match(output, /supports all 2 requests/);
  });

  it('asks the backend for its schema', async () => {
    const sent: [unknown, RequestInit | undefined][] = [];
    await check((url, init) => {
      sent.push([url, init]);
      return serving(WITH_CARD)();
    });
    assert.equal(sent[0][0], URL_);
    assert.equal(sent[0][1]?.method, 'POST');
    assert.match(String(sent[0][1]?.body), /__schema/);
  });

  it('fails on a request the backend does not support, naming it and why', async () => {
    const { code, output } = await check(serving(WITHOUT_CARD));
    assert.equal(code, 1);
    assert.match(output, /::error::.*does not support card: .*"card" on type "Query"/);
    assert.doesNotMatch(output, /support me:/);
  });

  it('passes a listed request and says how many are listed', async () => {
    const { code, output } = await check(serving(WITHOUT_CARD), { card: 'not released' });
    assert.equal(code, 0);
    assert.match(output, /1 of 2 requests is not supported yet, as listed/);
  });

  it('fails on an unlisted request while another is listed', async () => {
    const { code } = await check(serving('type Query { other: Int }'), { card: 'not released' });
    assert.equal(code, 1);
  });

  it('points out a listed request the backend now supports, without failing', async () => {
    const { code, output } = await check(serving(WITH_CARD), { card: 'not released' });
    assert.equal(code, 0);
    assert.match(output, /::notice::.*card is supported now: remove it from .*unsupported\.json/);
  });

  it('asks again when the backend does not answer', async () => {
    let calls = 0;
    const { code } = await check(() => {
      calls += 1;
      return calls < 3 ? Promise.reject(new Error('refused')) : serving(WITH_CARD)();
    });
    assert.equal(code, 0);
    assert.equal(calls, 3);
  });

  for (const [what, reply, reason] of [
    ['an HTTP error', () => Promise.resolve(answer({}, 503)), /HTTP 503/],
    ['an answer without a schema', () => Promise.resolve(answer({ errors: [] })), /no schema/],
    ['no connection', () => Promise.reject(new Error('refused')), /refused/],
  ] as const) {
    it(`says the schema could not be read, not that a request is unsupported, on ${what}`, async () => {
      const { code, output } = await check(reply);
      assert.equal(code, 2);
      assert.match(output, /::error::Could not read the schema of https:\/\/api\.example\.com/);
      assert.match(output, reason);
      assert.doesNotMatch(output, /does not support/);
    });
  }

  it('explains itself when called without a URL', async () => {
    const lines: string[] = [];
    assert.equal(await main([], { log: (line) => lines.push(line) }), 2);
    assert.match(lines.join('\n'), /Usage: /);
  });

  it('is a command', () => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.equal(status, 2);
    assert.match(stdout, /Usage: /);
  });

  it("lists only requests the app still makes in production's list", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, 'app/graphql', file), 'utf8');
    const requests = Object.keys(separateOperations(parse(read('generated.gql'))));
    const listed = Object.keys(JSON.parse(read('production-unsupported.json')));
    assert.deepEqual(
      listed.filter((name) => !requests.includes(name)),
      [],
    );
  });
});
