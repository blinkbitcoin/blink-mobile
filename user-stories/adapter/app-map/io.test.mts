import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { nodeIo } from './io.mts';

it('reads, writes and prints from the root it is given', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'app-map-io-'));
  try {
    const printed: string[] = [];
    const stream = { write: (text: string) => printed.push(text) };
    const io = nodeIo(root, { out: stream, err: stream });
    await writeFile(path.join(root, 'a.txt'), 'A');
    assert.equal(io.read('a.txt'), 'A');
    assert.equal(io.read('missing.txt'), null);
    io.write('b.txt', 'B');
    assert.equal(await readFile(path.join(root, 'b.txt'), 'utf8'), 'B');
    io.out('one');
    io.err('two');
    assert.deepEqual(printed, ['one\n', 'two\n']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
