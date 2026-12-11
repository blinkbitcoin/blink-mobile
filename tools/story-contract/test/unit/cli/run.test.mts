import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { USAGE } from '../../../src/cli/args.mts';
import { runCli } from '../../../src/cli/run.mts';
import { FIXTURE_PATH, fixtureFiles, fixtureGit, memoryFileSystem } from '../../support/fakes.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const CONFIG = '/repo/user-stories/story-contract.config.mts';

const runtimeWithStories = async () => {
  const fs = memoryFileSystem();
  const runner = fixtureGit(fs, await fixtureFiles());
  return fakeRuntime({
    modules: { [CONFIG]: { source: { repo: 'example/stories', path: FIXTURE_PATH } } },
    fs,
    runner,
  });
};

describe('runCli', () => {
  it('imports, then checks, through the configured source', async () => {
    const runtime = await runtimeWithStories();
    assert.equal(
      await runCli(['import', '--config', 'user-stories/story-contract.config.mts'], runtime),
      0,
    );
    assert.ok(runtime.fs.files.has('/repo/user-stories/index.json'));
    assert.equal(await runCli(['import', '--config', CONFIG, '--check'], runtime), 0);
    assert.match(runtime.logger.lines.at(-1)?.[1] ?? '', /^up to date with example\/stories@/);
  });

  it('verifies the imported tree offline, and fails it once it is broken', async () => {
    const runtime = await runtimeWithStories();
    await runCli(['import', '--config', CONFIG], runtime);
    const calls = (runtime.runner as unknown as { calls: unknown[] }).calls.length;
    assert.equal(await runCli(['verify', '--config', CONFIG], runtime), 0);
    assert.match(
      runtime.logger.lines.at(-1)?.[1] ?? '',
      /^\/repo\/user-stories is consistent: 28 stories, 32 scenarios, \d+ files$/,
    );
    assert.equal((runtime.runner as unknown as { calls: unknown[] }).calls.length, calls);
    runtime.fs.files.delete('/repo/user-stories/glossary.md');
    assert.equal(await runCli(['verify', '--config', CONFIG], runtime), 1);
    assert.match(runtime.logger.lines.at(-1)?.[1] ?? '', /missing: glossary\.md/);
  });

  it('fails a check that finds a difference, with exit code 1', async () => {
    const runtime = await runtimeWithStories();
    await runCli(['import', '--config', CONFIG], runtime);
    runtime.fs.files.delete('/repo/user-stories/glossary.md');
    assert.equal(await runCli(['import', '--config', CONFIG, '--check'], runtime), 1);
    assert.equal(runtime.logger.lines.at(-1)?.[0], 'error');
  });

  it('prints the help', async () => {
    const runtime = fakeRuntime();
    assert.equal(await runCli(['--help'], runtime), 0);
    assert.deepEqual(runtime.logger.lines, [['info', USAGE]]);
  });

  it('answers 2 for misuse', async () => {
    for (const argv of [[], ['compile'], ['import'], ['verify'], ['import', '--bogus']]) {
      const runtime = fakeRuntime();
      assert.equal(await runCli(argv, runtime), 2, argv.join(' '));
      assert.equal(runtime.logger.lines[0]?.[0], 'error');
    }
  });

  it('answers 1 and prints the stack for an unexpected error', async () => {
    const runtime = {
      ...fakeRuntime({ modules: { [CONFIG]: { source: { repo: 'o/r', path: 'p' } } } }),
      runner: { run: () => Promise.reject(new Error('boom')) },
    };
    assert.equal(await runCli(['import', '--config', CONFIG], runtime), 1);
    assert.match(runtime.logger.lines[0]?.[1] ?? '', /^Error: boom\n {4}at /);

    const thrower = { ...runtime, runner: { run: () => Promise.reject('plain') } };
    assert.equal(await runCli(['import', '--config', CONFIG], thrower), 1);
    assert.equal(thrower.logger.lines.at(-1)?.[1], 'plain');
  });
});
