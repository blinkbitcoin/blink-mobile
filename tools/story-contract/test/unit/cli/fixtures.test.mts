import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCli } from '../../../src/cli/run.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const CONFIG = '/repo/user-stories/story-contract.config.mts';
const FIXTURES = '/repo/user-stories/adapter/fixtures/index.mts';

const configWith = (contract: object) => ({
  source: { repo: 'o/r', path: 'docs' },
  contract: { flows: '../.maestro/stories', ...contract },
});

/** A runtime whose stop the test gives, once it has called the running service. */
const stoppable = (modules: Record<string, unknown>) => {
  const stopped = Promise.withResolvers<void>();
  const listening = Promise.withResolvers<void>();
  const runtime = {
    ...fakeRuntime({ modules }),
    untilStopped: () => {
      listening.resolve();
      return stopped.promise;
    },
  };
  return { runtime, stop: stopped.resolve, listening: listening.promise };
};

describe('fixtures command', () => {
  it('serves the consumer’s fixtures until stopped', async () => {
    const { runtime, stop, listening } = stoppable({
      [CONFIG]: configWith({ fixtures: 'adapter/fixtures/index.mts' }),
      [FIXTURES]: { account: async (params: object) => ({ phone: '+1', params }) },
    });
    const exit = runCli(['fixtures', '--config', CONFIG, '--port', '0'], runtime);
    await listening;
    const [, ready] = runtime.logger.lines.at(-1) ?? [];
    const url = /on (http:\/\/\S+)$/.exec(ready ?? '')?.[1] ?? '';
    assert.match(ready ?? '', /^fixtures: account on http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(`${url}/fixture`, {
      method: 'POST',
      body: JSON.stringify({ name: 'account', params: { kind: 'custodial' } }),
    });
    assert.deepEqual(await response.json(), { phone: '+1', params: { kind: 'custodial' } });
    assert.ok(
      runtime.logger.lines.some(([, line]) => line === 'fixture account {"kind":"custodial"}'),
    );
    const refused = await fetch(`${url}/fixture`, { method: 'POST', body: '{}' });
    assert.equal(refused.status, 400);
    stop();
    assert.equal(await exit, 0);
    assert.deepEqual(runtime.logger.lines.at(-1), ['info', 'fixtures: stopped']);
  });

  it('needs the config to name the fixtures module', async () => {
    const runtime = fakeRuntime({ modules: { [CONFIG]: configWith({}) } });
    assert.equal(await runCli(['fixtures', '--config', CONFIG], runtime), 1);
    assert.match(runtime.logger.lines.at(-1)?.[1] ?? '', /fixtures needs contract\.fixtures/);
    const bare = fakeRuntime({ modules: { [CONFIG]: { source: { repo: 'o/r', path: 'd' } } } });
    assert.equal(await runCli(['fixtures', '--config', CONFIG], bare), 1);
  });

  it('refuses a port that is no port', async () => {
    const runtime = fakeRuntime();
    assert.equal(await runCli(['fixtures', '--config', CONFIG, '--port', '70000'], runtime), 2);
    assert.match(runtime.logger.lines.at(-1)?.[1] ?? '', /--port takes a port number/);
  });
});
