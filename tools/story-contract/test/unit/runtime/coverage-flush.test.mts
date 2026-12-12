import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { countersOf, fileCoverage, mapsOf } from '../../support/coverage.mts';

/*
 * The coverage flush runs in the app, bundled by Metro: here with stand-ins for everything
 * it touches. Its entry runs in a bare context with the app's globals and react-native.
 */

const require = createRequire(import.meta.url);
type Deps = {
  url: string;
  session: string;
  coverage: () => unknown;
  post: (url: string, body: unknown) => Promise<{ need: string[] }>;
  every: (fn: () => void, ms: number) => void;
  onBackground: (fn: () => void) => void;
};
const startCoverageFlush = require('../../../runtime/coverage-flush.cjs') as (deps: Deps) => {
  send(force: boolean): Promise<void>;
};

type Body = { session: string; files: Record<string, Record<string, unknown>> };

const harness = (coverage: Record<string, unknown> | undefined) => {
  const posts: Body[] = [];
  const answers: (() => Promise<{ need: string[] }>)[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const background: (() => void)[] = [];
  const state = { coverage };
  const flush = startCoverageFlush({
    url: 'http://10.0.2.2:4010',
    session: 's1',
    coverage: () => state.coverage,
    post: (url, body) => {
      assert.equal(url, 'http://10.0.2.2:4010/coverage');
      posts.push(body as Body);
      return (answers.shift() ?? (async () => ({ need: [] })))();
    },
    every: (fn, ms) => void timers.push({ fn, ms }),
    onBackground: (fn) => void background.push(fn),
  });
  return { flush, posts, answers, timers, background, state };
};

const A = fileCoverage(mapsOf('/repo/app/a.ts'), countersOf([1, 0], [1], [1, 0]), 'a1');

describe('the coverage flush', () => {
  it('sends only counters, then the maps the service asks for, at once', async () => {
    const { flush, posts, answers, timers, background } = harness({ '/repo/app/a.ts': A });
    assert.deepEqual(
      timers.map(({ ms }) => ms),
      [2000],
    );
    assert.equal(background.length, 1);
    answers.push(async () => ({ need: ['a1'] }));
    await flush.send(false);
    assert.deepEqual(posts[0], {
      session: 's1',
      files: { a1: countersOf([1, 0], [1], [1, 0]) },
    });
    const { hash: _hash, ...withMaps } = A;
    assert.deepEqual(posts[1], { session: 's1', files: { a1: withMaps } });
    assert.equal(posts.length, 2);
  });

  it('sends again only when something ran since, on its timer or leaving the foreground', async () => {
    const { flush, posts, timers, background, state } = harness({ '/repo/app/a.ts': A });
    await flush.send(false);
    timers[0]?.fn();
    background[0]?.();
    await flush.send(false);
    assert.equal(posts.length, 1);
    state.coverage = {
      '/repo/app/a.ts': { ...A, s: { '0': 2, '1': 0 } },
      '/repo/app/unhashed.ts': { ...A, hash: undefined },
    };
    await flush.send(false);
    assert.equal(posts.length, 2);
    assert.deepEqual(Object.keys(posts[1]?.files ?? {}), ['a1']);
    await flush.send(true);
    assert.equal(posts.length, 3);
  });

  it('sends nothing before any module counted, and one send at a time', async () => {
    const empty = harness(undefined);
    await empty.flush.send(true);
    assert.equal(empty.posts.length, 0);

    const busy = harness({ '/repo/app/a.ts': A });
    const answer = Promise.withResolvers<{ need: string[] }>();
    busy.answers.push(() => answer.promise);
    const first = busy.flush.send(true);
    await busy.flush.send(true);
    assert.equal(busy.posts.length, 1);
    answer.resolve({ need: [] });
    await first;
  });

  it('tries again next time when the service cannot be reached', async () => {
    const { flush, posts, answers } = harness({ '/repo/app/a.ts': A });
    answers.push(async () => {
      throw new Error('connection refused');
    });
    await flush.send(false);
    await flush.send(false);
    assert.equal(posts.length, 2);
  });
});

describe('the coverage entry', async () => {
  const source = await readFile(
    new URL('../../../runtime/coverage-entry.cjs', import.meta.url),
    'utf8',
  );

  const run = (response: { ok: boolean; status: number; json: () => Promise<unknown> }) => {
    const fetched: { url: string; init: { method: string; headers: object; body: string } }[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    const listeners: ((state: string) => void)[] = [];
    const counters = { '/repo/app/a.ts': A };
    const context = {
      require: (name: string) =>
        name === 'react-native'
          ? {
              AppState: {
                addEventListener: (_: string, fn: (state: string) => void) => listeners.push(fn),
              },
            }
          : startCoverageFlush,
      fetch: async (url: string, init: { method: string; headers: object; body: string }) => {
        fetched.push({ url, init });
        return response;
      },
      setInterval: (fn: () => void, ms: number) => timers.push({ fn, ms }),
      Date,
      Math,
      JSON,
      Error,
      globalThis: { __coverage__: counters },
    };
    vm.runInNewContext(source.replace("'__STORY_COVERAGE_URL__'", '"http://h:1"'), context);
    return { fetched, timers, listeners };
  };

  it('sends the app’s counters to the URL the transformer wrote, on its timer and in the background', async () => {
    const { fetched, timers, listeners } = run({
      ok: true,
      status: 200,
      json: async () => ({ need: [] }),
    });
    assert.equal(timers[0]?.ms, 2000);
    listeners[0]?.('active');
    assert.equal(fetched.length, 0);
    listeners[0]?.('background');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(fetched[0]?.url, 'http://h:1/coverage');
    assert.equal(fetched[0]?.init.method, 'POST');
    const body = JSON.parse(fetched[0]?.init.body ?? '{}');
    assert.match(body.session, /^[a-z0-9]+-[a-z0-9]+$/);
    assert.deepEqual(Object.keys(body.files), ['a1']);
  });

  it('takes a refused send as not sent', async () => {
    const { fetched, timers } = run({ ok: false, status: 404, json: async () => ({}) });
    timers[0]?.fn();
    await new Promise((resolve) => setImmediate(resolve));
    timers[0]?.fn();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(fetched.length, 2);
  });
});
