import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { coverageStore } from '../../../src/app/coverage-store.mts';
import { runCli } from '../../../src/cli/run.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import { countersOf, mapsOf } from '../../support/coverage.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const CONFIG = '/repo/user-stories/story-contract.config.mts';

const configWith = (contract: object) => ({
  source: { repo: 'o/r', path: 'docs' },
  contract: { flows: '../.maestro/stories', ...contract },
});

describe('coverage command', () => {
  it('merges what a run collected into reports and writes the gap report', async () => {
    // istanbul writes its reports to disk itself: to a scratch directory.
    const out = await mkdtemp(path.join(tmpdir(), 'story-contract-coverage-'));
    try {
      const runtime = fakeRuntime({
        modules: {
          [CONFIG]: configWith({
            coverage: { root: '..', include: ['app/**/*.ts'], storyScript: 's.js', out },
          }),
        },
      });
      runtime.fs.files.set('/repo/app/a.ts', new Uint8Array());
      runtime.fs.files.set('/repo/app/b.ts', new Uint8Array());
      runtime.fs.files.set('/repo/app/c.ts', new Uint8Array());
      // The story was green in its latest run, after a red one.
      runtime.fs.files.set(
        '/repo/user-stories/reports/run-history.json',
        toBytes(
          JSON.stringify({
            formatVersion: 1,
            variants: {
              'custodial/a-001--x': [
                { at: 't1', commit: null, flow: 'sha256:f', status: 'red', reason: 'r' },
                { at: 't2', commit: null, flow: 'sha256:f', status: 'green', reason: '' },
              ],
            },
          }),
        ),
      );
      const store = coverageStore(runtime.fs, '/repo/user-stories/.cache/coverage');
      await store.saveMaps('a1', mapsOf('/repo/app/a.ts'));
      await store.saveMaps('a2', mapsOf('/repo/app/a.ts'));
      await store.saveMaps('b1', mapsOf('/repo/app/b.ts'));
      await store.saveSession({
        session: 's1',
        story: 'custodial/a/a-001--x',
        phase: 'steps',
        seq: 0,
        files: {
          a1: countersOf([1, 1], [1]),
          a2: countersOf([0, 0], [0]),
          b1: countersOf([1, 0], [0]),
        },
        start: null,
      });

      const exit = await runCli(['coverage', '--config', CONFIG], runtime);
      assert.equal(exit, 0, JSON.stringify(runtime.logger.lines));
      assert.deepEqual(runtime.logger.lines, [
        ['warn', 'coverage: app/a.ts changed during the run; the busiest version counts'],
        [
          'info',
          'coverage: the steps of 1 stories ran 2 of 3 files, 75% of their statements; 1 files and 1 functions no story reaches; the 1 green in their latest run reach 2 files.',
        ],
        [
          'info',
          `coverage: reports in ${out} (stories.json by story), gaps in /repo/user-stories/reports/e2e-gaps.md`,
        ],
      ]);
      assert.match(
        toText(runtime.fs.files.get('/repo/user-stories/reports/e2e-gaps.md') ?? new Uint8Array()),
        /## Files no story's steps ran \(1, 1 undecided\)/,
      );
    } finally {
      await rm(out, { recursive: true });
    }
  });

  it('needs contract.coverage', async () => {
    for (const config of [configWith({}), { source: { repo: 'o/r', path: 'd' } }]) {
      const runtime = fakeRuntime({ modules: { [CONFIG]: config } });
      assert.equal(await runCli(['coverage', '--config', CONFIG], runtime), 1);
      assert.match(runtime.logger.lines.at(-1)?.[1] ?? '', /coverage needs contract\.coverage/);
    }
  });
});
