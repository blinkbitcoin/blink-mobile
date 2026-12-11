import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ImportDone } from '../../../src/app/import-stories.mts';
import { reportImport, reportVerify } from '../../../src/cli/report.mts';
import { recordingLogger } from '../../support/fakes.mts';

const done = (overrides: Partial<ImportDone> = {}): ImportDone => ({
  kind: 'written',
  source: 'o/r',
  ref: 'main',
  sha: 'abc',
  summary: { stories: 3, scenarios: 4, multiScenario: 1, areas: { card: 2, send: 1 } },
  shots: { mode: 'copy', count: 2, bytes: 1_500_000, limitBytes: 30_000_000 },
  diff: { changed: [{ path: 'a', bytes: new Uint8Array() }], removed: [] },
  newer: null,
  ...overrides,
});

describe('reportImport', () => {
  it('reports a written import: counts, areas, shots and files', () => {
    const logger = recordingLogger();
    reportImport(done(), logger);
    assert.deepEqual(logger.lines, [
      [
        'info',
        'imported o/r@abc (main): 3 stories, 4 scenarios (1 stories with more than one), 2 areas\n  card 2, send 1',
      ],
      ['info', 'shots: 2 files, 1.50 MB, copied in (limit 30.00 MB)'],
      ['info', '1 files written, 0 removed'],
    ]);
  });

  it('reports linked shots', () => {
    const logger = recordingLogger();
    reportImport(
      done({ shots: { mode: 'link', count: 2, bytes: 40_000_000, limitBytes: 30_000_000 } }),
      logger,
    );
    assert.equal(
      logger.lines[1]?.[1],
      'shots: 2 files, 40.00 MB, over the limit, so linked to upstream instead of copied (limit 30.00 MB)',
    );
  });

  it('reports a passing check, and a ref that has moved on', () => {
    const logger = recordingLogger();
    reportImport({ ...done(), kind: 'checked' }, logger);
    reportImport({ ...done(), kind: 'checked', newer: 'def' }, logger);
    assert.equal(logger.lines.length, 3);
    assert.match(logger.lines[0]?.[1] ?? '', /^up to date with o\/r@abc \(main\): 3 stories/);
    assert.deepEqual(logger.lines[2], [
      'info',
      'main has moved on to def; run the import to take it',
    ]);
  });

  it('warns about a skipped import', () => {
    const logger = recordingLogger();
    reportImport({ kind: 'skipped', reason: 'gh is signed out' }, logger);
    assert.deepEqual(logger.lines, [['warn', 'import skipped: gh is signed out']]);
  });
  it('reports a consistent tree', () => {
    const logger = recordingLogger();
    reportVerify({ stories: 3, scenarios: 4, files: 9 }, '/out', logger);
    assert.deepEqual(logger.lines, [
      ['info', '/out is consistent: 3 stories, 4 scenarios, 9 files'],
    ]);
  });
});
