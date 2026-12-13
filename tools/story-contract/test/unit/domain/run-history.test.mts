import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  EMPTY_HISTORY,
  flakyVariants,
  HISTORY_LIMIT,
  latestResults,
  parseRunHistory,
  recordRun,
} from '../../../src/domain/run-history.mts';

const run = (status: 'green' | 'red', flow = 'f1', at = 't') =>
  [{ id: 'v', flow, status, reason: status === 'red' ? `failed at ${at}` : '' }] as const;

/** A step adding one run of `v` at the commit, failing with a reason naming both. */
const at =
  (commit: string | null, status: 'green' | 'red', flow = 'f1') =>
  (history: typeof EMPTY_HISTORY) =>
    recordRun(history, run(status, flow, `${commit}-${status}`), { at: 'now', commit });

describe('run history', () => {
  it('reads none as empty, a history as it is, and fails on anything else', () => {
    assert.equal(parseRunHistory(null, 'h.json'), EMPTY_HISTORY);
    assert.equal(parseRunHistory(undefined, 'h.json'), EMPTY_HISTORY);
    const history = { formatVersion: 1, variants: {} };
    assert.equal(parseRunHistory(history, 'h.json'), history);
    for (const raw of [
      {},
      { formatVersion: 2, variants: {} },
      { formatVersion: 1, variants: null },
      { formatVersion: 1 },
    ])
      assert.throws(
        () => parseRunHistory(raw, 'h.json'),
        (error: unknown) =>
          error instanceof StoryContractError && /h\.json is not a run history/.test(error.message),
      );
  });

  it('keeps the last runs of each variant', () => {
    let history = EMPTY_HISTORY;
    for (let index = 0; index < HISTORY_LIMIT + 2; index++)
      history = recordRun(history, run('green', 'f1', String(index)), {
        at: String(index),
        commit: 'c',
      });
    const entries = history.variants.v ?? [];
    assert.equal(entries.length, HISTORY_LIMIT);
    assert.equal(entries[0]?.at, '2');
  });

  it('calls flaky what passed and failed with one flow at one commit, and nothing else', () => {
    const steps = [
      at('c1', 'green'),
      at('c1', 'red'),
      at('c1', 'red'),
      at('c2', 'red'),
      at('c3', 'green'),
      at('c3', 'red', 'f2'),
      at(null, 'green'),
      at(null, 'red'),
    ];
    const history = steps.reduce((current, step) => step(current), EMPTY_HISTORY);
    assert.deepEqual(flakyVariants(history), [
      { id: 'v', commit: 'c1', green: 1, red: 2, lastReason: 'failed at c1-red' },
    ]);
  });
});

/** One run of a variant, with the result given. */
const entry = (status: 'green' | 'red') => ({
  at: 't',
  commit: null,
  flow: 'sha256:f',
  status,
  reason: '',
});

describe('latestResults', () => {
  it('takes each variant’s latest result, and none for a variant with no runs', () => {
    assert.deepEqual(
      [
        ...latestResults({
          formatVersion: 1,
          variants: { a: [entry('green'), entry('red')], b: [entry('green')], c: [] },
        }),
      ],
      [
        ['a', 'red'],
        ['b', 'green'],
      ],
    );
  });
});
