import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { fakeStorage } from '../test-page.mts';
import files from './fs.ts';

const FOLDER = '/data/documents/notes';
const FILE = `${FOLDER}/a.txt`;

beforeEach(() => Object.assign(globalThis, { localStorage: fakeStorage() }));

describe('the app’s files', () => {
  it('are there after they were written, as text or as the bytes it stands for', async () => {
    assert.equal(await files.exists(FILE), false);
    await files.mkdir();
    await files.writeFile(FILE, 'hello');
    assert.equal(await files.exists(FILE), true);
    assert.equal(await files.readFile(FILE, 'base64'), 'aGVsbG8=');
    await files.writeFile(FILE, 'aGVsbG8=', 'base64');
    assert.equal(await files.readFile(FILE), 'hello');
  });

  it('are read in part: from a place, for a length, or to the end', async () => {
    await files.writeFile(FILE, 'hello');
    assert.equal(await files.read(FILE, 2, 1), 'el');
    assert.equal(await files.read(FILE), 'hello');
  });

  it('grow, and go where they are moved', async () => {
    await files.appendFile(FILE, 'hel');
    await files.appendFile(FILE, 'lo');
    await files.moveFile(FILE, '/data/caches/b.txt');
    assert.equal(await files.exists(FILE), false);
    assert.equal(await files.readFile('/data/caches/b.txt'), 'hello');
  });

  it('say what they are, and are gone once their folder is deleted', async () => {
    await files.writeFile(FILE, 'hello');
    const [file] = await files.readDir(FOLDER);
    assert.deepEqual(
      [file?.name, file?.size, file?.isFile(), file?.isDirectory()],
      ['a.txt', 5, true, false],
    );
    const folder = await files.stat(FOLDER);
    assert.deepEqual([folder.size, folder.isFile(), folder.isDirectory()], [0, false, true]);
    await files.unlink(FOLDER);
    assert.equal(await files.exists(FILE), false);
  });

  it('cannot be read, deleted or looked up when they are not there', async () => {
    for (const call of [files.readFile, files.unlink, files.stat])
      await assert.rejects(call(FILE), { code: 'ENOENT' });
  });
});
