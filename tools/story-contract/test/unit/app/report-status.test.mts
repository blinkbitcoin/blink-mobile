import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { jsonReporter } from '../../../src/adapters/json-reporter.mts';
import { markdownReporter } from '../../../src/adapters/markdown-reporter.mts';
import { reportStatus } from '../../../src/app/report-status.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { outcome } from '../../support/builders.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const deps = (fs = memoryFileSystem()) => ({ fs, reporters: [jsonReporter(), markdownReporter()] });

describe('reportStatus', () => {
  it("writes every reporter's files, leaves the rest of the directory, and checks them", async () => {
    const fs = memoryFileSystem({ '/r/notes.md': 'mine' });
    const outcomes = [outcome()];
    const { report, diff } = await reportStatus(deps(fs), outcomes, {
      directory: '/r',
      check: false,
      orphans: [],
    });
    assert.equal(report.total.total, 1);
    assert.deepEqual(
      diff.changed.map((file) => file.path),
      ['status.json', 'status.md', 'pending-steps.md'],
    );
    assert.ok(fs.files.has('/r/notes.md'));
    const checked = await reportStatus(deps(fs), outcomes, {
      directory: '/r',
      check: true,
      orphans: [],
    });
    assert.deepEqual(checked.diff, { changed: [], removed: [] });
    await assert.rejects(
      reportStatus(deps(fs), [outcome({ storyId: 'send-002' })], {
        directory: '/r',
        check: true,
        orphans: [],
      }),
      (error: unknown) => error instanceof StoryContractError && error.code === 'drift',
    );
  });
});
