import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RunRow } from '../../../src/app/run-flows.mts';
import { HISTORY_FILE, recordHistory } from '../../../src/cli/run-history-file.mts';
import { contentHash } from '../../../src/domain/hash.mts';
import { toText } from '../../../src/domain/text.mts';
import { outcome } from '../../support/builders.mts';
import { failed, scriptedRunner } from '../../support/fakes.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const ROW = {
  variant: { name: 'send-001--pay', outcome: outcome(), plan: null as never },
  status: { kind: 'red', reason: 'no' },
  retried: false,
  artifacts: null,
  warnings: [],
} as RunRow;

describe('recordHistory', () => {
  it('records a run git cannot place with no commit, and a flow gone with the empty hash', async () => {
    const runtime = fakeRuntime({
      runner: scriptedRunner(() => failed('not a git repository', 128)),
    });
    const flaky = await recordHistory(runtime, {
      reports: '/r',
      rows: [ROW],
      fileOf: () => '/flows/missing.yaml',
    });
    assert.deepEqual(flaky, []);
    const history = JSON.parse(
      toText(runtime.fs.files.get(`/r/${HISTORY_FILE}`) ?? new Uint8Array()),
    );
    assert.deepEqual(history.variants['send-001--pay'], [
      {
        at: '2026-12-11T12:00:00.000Z',
        commit: null,
        flow: contentHash(new Uint8Array()),
        status: 'red',
        reason: 'no',
      },
    ]);
  });
});
