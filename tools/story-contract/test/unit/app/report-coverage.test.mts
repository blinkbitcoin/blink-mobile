import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { coverageStore } from '../../../src/app/coverage-store.mts';
import { reportCoverage, variantOfStory } from '../../../src/app/report-coverage.mts';
import type { FileCoverage } from '../../../src/domain/coverage.mts';
import type { CoverageConfig } from '../../../src/domain/coverage-config.mts';
import type { CoverageReport } from '../../../src/domain/coverage-gaps.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toText } from '../../../src/domain/text.mts';
import { countersOf, fileCoverage, mapsOf } from '../../support/coverage.mts';
import { type MemoryFileSystem, memoryFileSystem, recordingLogger } from '../../support/fakes.mts';

const ROOT = '/repo';
const RAW = '/repo/user-stories/.cache/coverage';

const COVERAGE: CoverageConfig = {
  root: ROOT,
  include: ['app/**/*.ts', 'index.ts'],
  exclude: ['**/*.spec.ts'],
  storyScript: '/repo/s.js',
  raw: RAW,
  out: '/repo/coverage-e2e',
  decisions: '/repo/user-stories/coverage-decisions.json',
  jest: '/repo/coverage/coverage-final.json',
  knip: '/repo/knip.json',
};

/** The app's files, two sessions of two stories, and what the reports are compared with. */
const collected = async (extra: Record<string, string> = {}) => {
  const fs = memoryFileSystem({
    '/repo/app/a.ts': '',
    '/repo/app/b.ts': '',
    '/repo/app/a.spec.ts': '',
    '/repo/app/never.ts': '',
    '/repo/app/login.ts': '',
    '/repo/index.ts': '',
    '/repo/lib/other.ts': '',
    ...extra,
  });
  const store = coverageStore(fs, RAW);
  await store.saveMaps('a1', mapsOf('/repo/app/a.ts', ['main', 'unused']));
  await store.saveMaps('b1', mapsOf('/repo/app/b.ts'));
  await store.saveMaps('x1', mapsOf('/repo/lib/other.ts'));
  await store.saveMaps('l1', mapsOf('/repo/app/login.ts'));
  // A file from outside the root (a package Metro resolved elsewhere): never in scope.
  await store.saveMaps('o1', mapsOf('/elsewhere/app/a.ts'));
  // The send story's setup logged in through a screen of its own, then relaunched the app.
  await store.saveSession({
    session: 'login',
    story: 'custodial/send/send-001--pay',
    phase: 'setup',
    seq: 0,
    files: { l1: countersOf([1, 1], [1]), a1: countersOf([5, 5], [5, 5]) },
    start: null,
  });
  await store.saveSession({
    session: 's1',
    story: 'custodial/send/send-001--pay',
    phase: 'steps',
    seq: 1,
    files: {
      a1: countersOf([1, 1], [1, 0]),
      x1: countersOf([1, 1], [1]),
      o1: countersOf([1, 1], [1]),
    },
    // Its starting state: the app drawn, before the steps ran the rest.
    start: { a1: countersOf([1, 0], [1, 0]) },
  });
  await store.saveSession({
    session: 's2',
    story: 'custodial/home/home-001--look',
    phase: 'setup',
    seq: 2,
    files: { a1: countersOf([1, 0], [1, 0]), b1: countersOf([1, 0], [1]) },
    start: null,
  });
  return { fs, store };
};

const run = async (fs: MemoryFileSystem, store = coverageStore(fs, RAW)) => {
  const written: { files: readonly FileCoverage[]; directory: string }[] = [];
  const rendered: CoverageReport[] = [];
  const logger = recordingLogger();
  const report = await reportCoverage(
    {
      fs,
      store,
      reporter: {
        write: async (files, directory) => {
          written.push({ files, directory });
        },
      },
      renderGaps: (gaps) => {
        rendered.push(gaps);
        return 'gaps\n';
      },
      logger,
    },
    {
      coverage: COVERAGE,
      reports: '/repo/user-stories/reports',
      // The send story was green in its latest run; the home story has none recorded.
      results: new Map([['custodial/send-001--pay', 'green' as const]]),
    },
  );
  return { report, written, rendered, logger };
};

describe('reportCoverage', () => {
  it('reports what the stories’ own steps ran, by story, and what they do not reach', async () => {
    const { fs, store } = await collected({
      '/repo/coverage/coverage-final.json': JSON.stringify({
        '/repo/app/never.ts': fileCoverage(mapsOf('/repo/app/never.ts'), countersOf([1, 1], [1])),
      }),
      '/repo/knip.json': JSON.stringify({ issues: [{ file: 'app/never.ts', files: [{}] }] }),
      '/repo/user-stories/coverage-decisions.json': JSON.stringify({ 'app/gone.ts': 'delete' }),
    });
    const { report, written, rendered, logger } = await run(fs, store);

    assert.deepEqual(
      written.map(({ files, directory }) => [directory, files.map((file) => file.path)]),
      [['/repo/coverage-e2e', ['/repo/app/a.ts']]],
    );
    // Only the send story's steps ran anything: a.ts's second statement, past its start.
    assert.deepEqual(report.loaded, {
      files: 1,
      statements: { covered: 1, total: 2 },
      branches: { covered: 0, total: 2 },
      functions: { covered: 0, total: 2 },
    });
    assert.equal(report.scope, 5);
    assert.equal(report.stories, 2);
    assert.deepEqual(
      report.gaps.neverLoaded.map((gap) => [gap.file, gap.setup, gap.jest, gap.knip]),
      [
        ['app/b.ts', true, 'not in its report', null],
        ['app/login.ts', true, 'not in its report', null],
        ['app/never.ts', false, '100% of statements', 'unused file'],
        ['index.ts', false, 'not in its report', null],
      ],
    );
    assert.deepEqual(
      report.gaps.uncalled.map((gap) => [gap.key, gap.setup]),
      [
        ['app/a.ts#main', true],
        ['app/a.ts#unused', true],
      ],
    );
    assert.deepEqual(report.gaps.stale, ['app/gone.ts']);
    assert.deepEqual(rendered, [report]);
    assert.equal(
      toText(fs.files.get('/repo/user-stories/reports/e2e-gaps.md') ?? new Uint8Array()),
      'gaps\n',
    );

    const stories = JSON.parse(
      toText(fs.files.get('/repo/coverage-e2e/stories.json') ?? new Uint8Array()),
    );
    assert.deepEqual(Object.keys(stories), [
      'custodial/home/home-001--look',
      'custodial/send/send-001--pay',
    ]);
    // The send story's steps ran the second statement of a.ts; its start had drawn the first.
    assert.deepEqual(stories['custodial/send/send-001--pay'], {
      result: 'green',
      steps: {
        files: 1,
        statements: { covered: 1, total: 2 },
        branches: { covered: 0, total: 2 },
        functions: { covered: 0, total: 2 },
        paths: ['app/a.ts'],
      },
      startOnly: ['app/login.ts'],
    });
    // The home story never reached its steps: all it ran was its starting state.
    assert.deepEqual(stories['custodial/home/home-001--look'].steps.paths, []);
    assert.equal(stories['custodial/home/home-001--look'].result, null);
    assert.deepEqual(stories['custodial/home/home-001--look'].startOnly, ['app/a.ts', 'app/b.ts']);
    assert.deepEqual(logger.lines, []);
  });

  it('warns when the reports to compare with are missing, and goes on without them', async () => {
    const { fs } = await collected();
    const { report, logger } = await run(fs);
    assert.ok(report.gaps.neverLoaded.every((gap) => gap.jest === null && gap.knip === null));
    assert.deepEqual(logger.lines, [
      [
        'warn',
        'coverage: no Jest report at /repo/coverage/coverage-final.json, so none to compare with',
      ],
      ['warn', 'coverage: no knip report at /repo/knip.json, so none to compare with'],
    ]);
  });

  it('names the files that changed during the run, relative to the root', async () => {
    const { fs, store } = await collected();
    await store.saveMaps('a2', mapsOf('/repo/app/a.ts'));
    // Loaded, but gone from disk since: its functions are keyed without its text.
    await store.saveMaps('v1', mapsOf('/repo/app/vanished.ts', ['(anonymous_0)']));
    await store.saveSession({
      session: 's3',
      story: 'custodial/home/home-001--look',
      phase: 'steps',
      seq: 3,
      files: { a2: countersOf([0, 0], [0]), v1: countersOf([1, 0], [0]) },
      start: null,
    });
    const { report } = await run(fs, store);
    assert.deepEqual(report.superseded, ['app/a.ts']);
    assert.ok(report.gaps.uncalled.some((gap) => gap.key === 'app/vanished.ts#(anonymous)@1'));
  });

  it('needs no Jest or knip report when none is configured, and lists a root glob’s files', async () => {
    const { fs, store } = await collected();
    const written: string[] = [];
    const report = await reportCoverage(
      {
        fs,
        store,
        reporter: { write: async (_files, directory) => void written.push(directory) },
        renderGaps: () => '',
        logger: recordingLogger(),
      },
      {
        coverage: { ...COVERAGE, include: ['**/*.ts'], exclude: [], jest: null, knip: null },
        reports: '/r',
      },
    );
    assert.equal(report.scope, 7);
    assert.deepEqual(written, ['/repo/coverage-e2e']);
  });

  it('fails when nothing was collected, or a report to compare with is not JSON', async () => {
    await assert.rejects(
      run(memoryFileSystem()),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'coverage' &&
        /no coverage collected: run the flows with `run --coverage`/.test(error.message),
    );
    const { fs, store } = await collected({ '/repo/knip.json': '{' });
    await assert.rejects(
      run(fs, store),
      (error: unknown) =>
        error instanceof StoryContractError && /\/repo\/knip\.json is not JSON/.test(error.message),
    );
  });
});

describe('variantOfStory', () => {
  it('names a story’s variant as a run does: its flow without the area', () => {
    assert.equal(variantOfStory('custodial/send/send-001--pay'), 'custodial/send-001--pay');
    assert.equal(variantOfStory('send/send-001--pay'), 'send-001--pay');
  });
});
