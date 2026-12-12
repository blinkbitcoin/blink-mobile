import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hitsOf,
  lessCounters,
  parseCoveragePost,
  stepsOf,
  sumCounters,
  token,
} from '../../../src/domain/coverage.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { countersOf, mapsOf } from '../../support/coverage.mts';

const refused = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'fixture' &&
  error.message.includes(fragment);

describe('parseCoveragePost', () => {
  it('reads each file’s counters, and its maps when they are sent', () => {
    const maps = mapsOf('/app/a.ts');
    const post = parseCoveragePost({
      session: 's-1',
      files: { h1: countersOf([1, 0], [1]), h2: { ...countersOf([0, 0], [0]), ...maps } },
    });
    assert.equal(post.session, 's-1');
    assert.deepEqual(post.files, [
      { hash: 'h1', counters: countersOf([1, 0], [1]), maps: null },
      { hash: 'h2', counters: countersOf([0, 0], [0]), maps },
    ]);
  });

  it('refuses a malformed post, saying what is wrong', () => {
    const counters = countersOf([1, 0], [1]);
    const cases: [unknown, string][] = [
      [null, 'the body must be an object'],
      [[], 'the body must be an object'],
      [{ session: 's' }, 'files must be an object'],
      [{ session: '../x', files: {} }, 'session must be a token'],
      [{ session: 's', files: { 'a/b': counters } }, 'a file hash must be a token'],
      [{ session: 's', files: { h: 1 } }, 'file h is not an object'],
      [{ session: 's', files: { h: { s: {}, f: {} } } }, 'file h has no counters'],
      [{ session: 's', files: { h: { ...counters, statementMap: {} } } }, 'incomplete maps'],
    ];
    for (const [body, fragment] of cases)
      assert.throws(() => parseCoveragePost(body), refused(fragment), fragment);
    assert.throws(() => token(7, 'x'), refused('x must be a token'));
  });
});

describe('counters', () => {
  it('sums the counters of the same file, branch paths each', () => {
    assert.deepEqual(
      sumCounters([countersOf([1, 0], [1], [1, 0]), countersOf([2, 1], [0], [0, 3])]),
      countersOf([3, 1], [1], [1, 3]),
    );
    assert.deepEqual(sumCounters([]), { s: {}, f: {}, b: {} });
    assert.deepEqual(
      sumCounters([
        { s: {}, f: {}, b: { '0': [1, 1] } },
        { s: {}, f: {}, b: { '0': [2] } },
      ]).b,
      { '0': [3, 1] },
    );
  });

  it('takes away what ran before, never below none', () => {
    const now = countersOf([3, 1], [2], [1, 4]);
    assert.deepEqual(
      lessCounters(now, countersOf([1, 1], [0], [1, 1])),
      countersOf([2, 0], [2], [0, 3]),
    );
    assert.deepEqual(lessCounters(now, undefined), now);
    assert.deepEqual(
      lessCounters(now, { s: {}, f: { '0': 9 }, b: {} }),
      countersOf([3, 1], [0], [1, 4]),
    );
  });

  it('counts a session’s steps from its starting state', () => {
    const files = { a1: countersOf([3, 1], [2]), b1: countersOf([1, 0], [1]) };
    const session = { session: 's', story: 'x', seq: 0, files } as const;
    assert.deepEqual(stepsOf({ ...session, phase: 'setup', start: null }), {});
    assert.deepEqual(stepsOf({ ...session, phase: 'steps', start: null }), files);
    assert.deepEqual(
      stepsOf({ ...session, phase: 'steps', start: { a1: countersOf([1, 1], [1]) } }),
      {
        a1: countersOf([2, 0], [1]),
        b1: countersOf([1, 0], [1]),
      },
    );
  });

  it('adds every count up', () => {
    assert.equal(hitsOf(countersOf([1, 2], [3], [4, 5])), 15);
  });
});
