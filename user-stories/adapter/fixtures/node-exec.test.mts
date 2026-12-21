import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nodeExec } from './node-exec.mts';

describe('nodeExec', () => {
  it('answers what the program prints', async () => {
    assert.equal(await nodeExec(process.execPath, ['-e', 'process.stdout.write("hi")']), 'hi');
  });

  it('fails with what it wrote to stderr, or the error itself', async () => {
    await assert.rejects(
      nodeExec(process.execPath, ['-e', 'console.error("broken"); process.exit(3)']),
      /failed: broken$/,
    );
    await assert.rejects(
      nodeExec('/nonexistent/program', []),
      /\/nonexistent\/program {2}failed: .*ENOENT/,
    );
  });
});
