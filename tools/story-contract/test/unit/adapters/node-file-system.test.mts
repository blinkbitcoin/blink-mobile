import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { nodeFileSystem } from '../../../src/adapters/node-file-system.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';

const refused = (error: unknown) => error instanceof StoryContractError && error.code === 'usage';

describe('NodeFileSystem', () => {
  const fs = nodeFileSystem();
  let root = '';

  before(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'story-contract-test-'));
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes into new directories, reads, lists and removes', async () => {
    await fs.write(path.join(root, 'tree/b/two.txt'), toBytes('2'));
    await fs.write(path.join(root, 'tree/a.txt'), toBytes('1'));
    await symlink(path.join(root, 'tree/a.txt'), path.join(root, 'tree/link.txt'));
    assert.equal(toText((await fs.read(path.join(root, 'tree/a.txt'))) ?? new Uint8Array()), '1');
    assert.deepEqual(await fs.list(path.join(root, 'tree')), ['a.txt', 'b/two.txt']);
    await fs.remove(path.join(root, 'tree/a.txt'));
    await fs.remove(path.join(root, 'tree/never-there.txt'));
    assert.equal(await fs.read(path.join(root, 'tree/a.txt')), null);
  });

  it('answers nothing for what is missing and rethrows other errors', async () => {
    assert.deepEqual(await fs.list(path.join(root, 'missing')), []);
    await fs.write(path.join(root, 'file.txt'), toBytes('x'));
    await assert.rejects(fs.read(root), { code: 'EISDIR' });
    await assert.rejects(fs.list(path.join(root, 'file.txt')), { code: 'ENOTDIR' });
  });

  it('makes scratch directories and deletes only those', async () => {
    const scratch = await fs.makeTempDir('story-contract-');
    await fs.write(path.join(scratch, 'deep/file'), toBytes('x'));
    await fs.removeTempDir(scratch);
    await assert.rejects(stat(scratch), { code: 'ENOENT' });

    await assert.rejects(fs.removeTempDir(root.replace('story-contract-test-', 'other-')), refused);
    await assert.rejects(fs.removeTempDir('/'), refused);
    await assert.rejects(fs.removeTempDir(path.join(process.cwd(), 'story-contract-x')), refused);
  });
});
