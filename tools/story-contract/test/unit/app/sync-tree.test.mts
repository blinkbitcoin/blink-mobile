import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { syncTree } from '../../../src/app/sync-tree.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const options = {
  directory: '/out',
  owns: (path: string) => path.endsWith('.yaml'),
  remedy: 'x run',
};

const setup = () =>
  memoryFileSystem({ '/out/a.yaml': 'old', '/out/stale.yaml': 's', '/out/README.md': 'mine' });

describe('syncTree', () => {
  it('writes what differs and deletes what is no longer planned, only among its own files', async () => {
    const fs = setup();
    const diff = await syncTree(fs, [{ path: 'a.yaml', bytes: toBytes('new') }], {
      ...options,
      check: false,
    });
    assert.deepEqual(diff.removed, ['stale.yaml']);
    assert.equal(toText(fs.files.get('/out/a.yaml') ?? new Uint8Array()), 'new');
    assert.ok(!fs.files.has('/out/stale.yaml'));
    assert.ok(fs.files.has('/out/README.md'));
  });

  it('under check, fails listing the differences, and writes nothing', async () => {
    const fs = setup();
    await assert.rejects(
      syncTree(fs, [{ path: 'a.yaml', bytes: toBytes('new') }], { ...options, check: true }),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'drift' &&
        error.message ===
          '/out is out of date; run x run:\n  differs or missing: a.yaml\n  stale: stale.yaml',
    );
    assert.equal(toText(fs.files.get('/out/a.yaml') ?? new Uint8Array()), 'old');
    const same = await syncTree(
      fs,
      [
        { path: 'a.yaml', bytes: toBytes('old') },
        { path: 'stale.yaml', bytes: toBytes('s') },
      ],
      {
        ...options,
        check: true,
      },
    );
    assert.deepEqual(same, { changed: [], removed: [] });
  });
});
