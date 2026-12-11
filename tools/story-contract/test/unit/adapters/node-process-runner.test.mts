import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nodeProcessRunner } from '../../../src/adapters/node-process-runner.mts';

describe('NodeProcessRunner', () => {
  const runner = nodeProcessRunner();

  it('captures the exit code and both streams', async () => {
    const script = 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)';
    assert.deepEqual(await runner.run(process.execPath, ['-e', script]), {
      code: 3,
      stdout: 'out',
      stderr: 'err',
    });
  });

  it('answers 127 for a program that cannot start', async () => {
    const result = await runner.run('story-contract-no-such-program', []);
    assert.equal(result.code, 127);
    assert.match(result.stderr, /ENOENT/);
  });

  it('answers 1 for a program killed by a signal', async () => {
    const result = await runner.run(process.execPath, [
      '-e',
      'process.kill(process.pid, "SIGKILL")',
    ]);
    assert.equal(result.code, 1);
  });
});
