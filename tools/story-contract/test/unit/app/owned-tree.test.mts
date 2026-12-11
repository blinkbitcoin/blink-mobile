import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyDiff, readOwned } from '../../../src/app/owned-tree.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

describe('owned tree', () => {
  it('reads only the files an import owns', async () => {
    const fs = memoryFileSystem({
      '/out/index.json': '{}',
      '/out/send/send-001.feature': 'F',
      '/out/story-contract.config.mts': 'c',
    });
    const owned = await readOwned(fs, '/out');
    assert.deepEqual([...owned.keys()].toSorted(), ['index.json', 'send/send-001.feature']);
    assert.equal(toText(owned.get('index.json') ?? new Uint8Array()), '{}');
  });

  it('reads a file that vanished after listing as empty', async () => {
    const fs = { ...memoryFileSystem({ '/out/index.json': '{}' }), read: async () => null };
    assert.deepEqual([...(await readOwned(fs, '/out'))], [['index.json', new Uint8Array()]]);
  });

  it('writes the changed files and removes the stale ones', async () => {
    const fs = memoryFileSystem({ '/out/old.feature': 'x', '/out/keep.json': 'k' });
    await applyDiff(fs, '/out', {
      changed: [{ path: 'send/send-001.feature', bytes: toBytes('F') }],
      removed: ['old.feature'],
    });
    assert.deepEqual([...fs.files.keys()].toSorted(), [
      '/out/keep.json',
      '/out/send/send-001.feature',
    ]);
  });
});
