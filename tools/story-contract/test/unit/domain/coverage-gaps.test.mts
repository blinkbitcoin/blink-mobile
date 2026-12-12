import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  coverageGaps,
  type GapInput,
  parseDecisions,
  parseKnip,
} from '../../../src/domain/coverage-gaps.mts';
import type { FileSummary } from '../../../src/domain/coverage-merge.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

const summary = (path: string, functions: [string, number, number][]): FileSummary => ({
  path,
  statements: { covered: 1, total: 4 },
  branches: { covered: 0, total: 0 },
  functions: functions.map(([name, line, hits]) => ({
    name,
    line,
    loc: { start: { line, column: 0 }, end: { line, column: 40 } },
    hits,
  })),
});

describe('parseDecisions', () => {
  it('reads each verdict, a kept one with its reason', () => {
    assert.deepEqual(parseDecisions(null), new Map());
    assert.deepEqual(
      parseDecisions({
        'app/a.ts': 'needs-story',
        'app/b.ts#old': 'delete',
        'app/c.ts': 'keep: only a deep link reaches it ',
      }),
      new Map([
        ['app/a.ts', { verdict: 'needs-story', reason: null }],
        ['app/b.ts#old', { verdict: 'delete', reason: null }],
        ['app/c.ts', { verdict: 'keep', reason: 'only a deep link reaches it' }],
      ]),
    );
  });

  it('fails on a verdict it does not know, or a keep without a reason', () => {
    for (const value of ['maybe', 'keep', 'keep: ', 3])
      assert.throws(
        () => parseDecisions({ 'app/a.ts': value }),
        failsWith('coverage decision "app/a.ts" must be needs-story, delete or "keep: <reason>"'),
      );
    assert.throws(() => parseDecisions('app/a.ts'), failsWith('must be an object'));
  });
});

describe('parseKnip', () => {
  it('reads the unused files and the unused exports by file', () => {
    const knip = parseKnip({
      issues: [
        { file: 'app/dead.ts', files: [{ name: 'app/dead.ts' }], exports: [] },
        { file: 'app/x.ts', files: [], exports: [{ name: 'unused' }, { line: 3 }] },
        { file: 'app/y.ts', exports: 'odd' },
        { files: [{}] },
      ],
    });
    assert.deepEqual(knip.files, new Set(['app/dead.ts']));
    assert.deepEqual(
      knip.exports,
      new Map([
        ['app/dead.ts', new Set()],
        ['app/x.ts', new Set(['unused'])],
        ['app/y.ts', new Set()],
      ]),
    );
  });

  it('fails on a report without an issues list', () => {
    assert.throws(() => parseKnip({}), failsWith('the knip report has no issues list'));
    assert.throws(() => parseKnip(null), failsWith('no issues list'));
  });
});

describe('coverageGaps', () => {
  const input: GapInput = {
    scope: ['app/a.ts', 'app/b.ts', 'app/dead.ts', 'app/new.ts'],
    loaded: [
      summary('app/a.ts', [
        ['main', 1, 2],
        ['helper', 5, 0],
        ['(anonymous_1)', 9, 0],
      ]),
      summary('app/b.ts', [['run', 1, 1]]),
    ],
    // Setup ran new.ts, and a.ts's helper, which no story's steps did.
    setup: new Map([
      ['app/new.ts', summary('app/new.ts', [])],
      ['app/a.ts', summary('app/a.ts', [['helper', 5, 1]])],
    ]),
    // Without a.ts's text its unnamed function is keyed by its line (function-keys.test.mts).
    sources: new Map(),
    jest: new Map([
      ['app/a.ts', summary('app/a.ts', [['helper', 5, 3]])],
      ['app/dead.ts', summary('app/dead.ts', [])],
    ]),
    knip: {
      files: new Set(['app/dead.ts']),
      exports: new Map([['app/a.ts', new Set(['helper'])]]),
    },
    decisions: new Map([
      ['app/dead.ts', { verdict: 'delete', reason: null }],
      ['app/a.ts#(anonymous)@9', { verdict: 'keep', reason: 'error path' }],
      ['app/b.ts', { verdict: 'needs-story', reason: null }],
    ]),
  };

  it('lists the files never loaded and the functions never called, undecided first', () => {
    const gaps = coverageGaps(input);
    assert.deepEqual(gaps.neverLoaded, [
      {
        key: 'app/new.ts',
        file: 'app/new.ts',
        fn: null,
        jest: 'not in its report',
        knip: null,
        setup: true,
        decision: null,
      },
      {
        key: 'app/dead.ts',
        file: 'app/dead.ts',
        fn: null,
        jest: '25% of statements',
        knip: 'unused file',
        setup: false,
        decision: { verdict: 'delete', reason: null },
      },
    ]);
    assert.deepEqual(gaps.uncalled, [
      {
        key: 'app/a.ts#helper',
        file: 'app/a.ts',
        fn: { name: 'helper', line: 5 },
        jest: 'called',
        knip: 'unused export',
        setup: true,
        decision: null,
      },
      {
        key: 'app/a.ts#(anonymous)@9',
        file: 'app/a.ts',
        fn: { name: '(anonymous_1)', line: 9 },
        jest: 'not in its report',
        knip: null,
        setup: false,
        decision: { verdict: 'keep', reason: 'error path' },
      },
    ]);
    assert.deepEqual(gaps.stale, ['app/b.ts']);
  });

  it('says nothing of Jest or knip without their reports', () => {
    const gaps = coverageGaps({ ...input, jest: null, knip: null, decisions: new Map() });
    assert.ok([...gaps.neverLoaded, ...gaps.uncalled].every((gap) => gap.jest === null));
    assert.ok([...gaps.neverLoaded, ...gaps.uncalled].every((gap) => gap.knip === null));
    assert.equal(
      coverageGaps({
        ...input,
        jest: new Map([['app/a.ts', summary('app/a.ts', [['helper', 5, 0]])]]),
      }).uncalled[0]?.jest,
      'not called',
    );
  });
});
