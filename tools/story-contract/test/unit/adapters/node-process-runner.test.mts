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

  it('adds the variables it is given to the environment', async () => {
    const script =
      'process.stdout.write(process.env.STORY_CONTRACT_TEST + ":" + (process.env.PATH ? 1 : 0))';
    const result = await runner.run(process.execPath, ['-e', script], {
      env: { STORY_CONTRACT_TEST: 'set' },
    });
    assert.equal(result.stdout, 'set:1');
  });

  it('writes the input to stdin and runs in the directory it is given', async () => {
    const script =
      'let t = ""; process.stdin.on("data", (c) => (t += c)); process.stdin.on("end", () => process.stdout.write(t + ":" + process.cwd()))';
    const result = await runner.run(process.execPath, ['-e', script], {
      input: 'prompt',
      cwd: '/',
    });
    assert.equal(result.stdout, 'prompt:/');
  });

  it('survives a program that exits before reading its input', async () => {
    const result = await runner.run(process.execPath, ['-e', 'process.exit(0)'], {
      input: 'x'.repeat(1_000_000),
    });
    assert.equal(result.code, 0);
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
