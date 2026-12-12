import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionRecord } from '../../../src/domain/coverage.mts';
import {
  mergeSessions,
  percent,
  sessionsByStory,
  summarize,
  totalsOf,
} from '../../../src/domain/coverage-merge.mts';
import { at, countersOf, fileCoverage, mapsOf } from '../../support/coverage.mts';

const session = (
  id: string,
  story: string | null,
  files: SessionRecord['files'],
): SessionRecord => ({
  session: id,
  story,
  phase: 'steps',
  seq: 0,
  files,
  start: null,
});

describe('mergeSessions', () => {
  it('sums each file over the sessions and joins it to its maps', () => {
    const maps = new Map([
      ['a1', mapsOf('/app/a.ts')],
      ['b1', mapsOf('/app/b.ts')],
    ]);
    const merged = mergeSessions(
      [
        session('s1', 'x', { b1: countersOf([1, 0], [1]), a1: countersOf([1, 0], [1]) }),
        session('s2', 'y', { a1: countersOf([0, 1], [1]), unmapped: countersOf([9, 9], [9]) }),
      ],
      maps,
    );
    assert.deepEqual(merged, {
      files: [
        fileCoverage(mapsOf('/app/a.ts'), countersOf([1, 1], [2]), 'a1'),
        fileCoverage(mapsOf('/app/b.ts'), countersOf([1, 0], [1]), 'b1'),
      ],
      superseded: [],
    });
  });

  it('keeps the busiest version of a file that changed during the run, and names it', () => {
    const maps = new Map([
      ['old', mapsOf('/app/a.ts')],
      ['new', mapsOf('/app/a.ts')],
    ]);
    const merged = mergeSessions(
      [session('s1', 'x', { old: countersOf([1, 0], [0]), new: countersOf([1, 1], [1]) })],
      maps,
    );
    assert.deepEqual(
      merged.files.map((file) => file.hash),
      ['new'],
    );
    assert.deepEqual(merged.superseded, ['/app/a.ts']);
    const reversed = mergeSessions(
      [session('s1', 'x', { new: countersOf([1, 1], [1]), old: countersOf([1, 0], [0]) })],
      maps,
    );
    assert.deepEqual(
      reversed.files.map((file) => file.hash),
      ['new'],
    );
  });
});

describe('sessionsByStory', () => {
  it('groups sessions by story, leaving out those before any story', () => {
    const grouped = sessionsByStory([
      session('s1', 'z', {}),
      session('s2', null, {}),
      session('s3', 'a', {}),
      session('s4', 'z', {}),
    ]);
    assert.deepEqual(
      [...grouped].map(([story, all]) => [story, all.map((one) => one.session)]),
      [
        ['a', ['s3']],
        ['z', ['s1', 's4']],
      ],
    );
  });
});

describe('summaries', () => {
  it('counts what ran of each file, and totals them', () => {
    const summary = summarize(
      fileCoverage(mapsOf('/app/a.ts', ['main', 'helper']), countersOf([2, 0], [3], [1, 0])),
    );
    assert.deepEqual(summary, {
      path: '/app/a.ts',
      statements: { covered: 1, total: 2 },
      branches: { covered: 1, total: 2 },
      functions: [
        { name: 'main', line: 1, loc: at(1), hits: 3 },
        { name: 'helper', line: 2, loc: at(2), hits: 0 },
      ],
    });
    assert.deepEqual(totalsOf([summary, summary]), {
      files: 2,
      statements: { covered: 2, total: 4 },
      branches: { covered: 2, total: 4 },
      functions: { covered: 2, total: 4 },
    });
    assert.deepEqual(totalsOf([]).statements, { covered: 0, total: 0 });
  });

  it('gives a percentage with one decimal, 100 for nothing to cover', () => {
    assert.equal(percent({ covered: 1, total: 3 }), 33.3);
    assert.equal(percent({ covered: 0, total: 0 }), 100);
  });
});
