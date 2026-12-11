import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadConfig } from '../../../src/cli/config.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const isConfig = (error: unknown) => error instanceof StoryContractError && error.code === 'config';

describe('loadConfig', () => {
  it('loads the module relative to the working directory, and the output relative to it', async () => {
    const runtime = fakeRuntime({
      modules: {
        '/repo/user-stories/story-contract.config.mts': { source: { repo: 'o/r', path: 'docs' } },
      },
      cwd: '/repo/tools/lib',
    });
    const loaded = await loadConfig(runtime, '../../user-stories/story-contract.config.mts');
    assert.equal(loaded.outputDir, '/repo/user-stories');
    assert.equal(loaded.config.source.repo, 'o/r');
  });

  it('fails as a config error when the module cannot be loaded or is invalid', async () => {
    await assert.rejects(
      loadConfig(fakeRuntime(), 'missing.mts'),
      (error: unknown) => isConfig(error) && (error as Error).message.includes('/repo/missing.mts'),
    );
    await assert.rejects(
      loadConfig(fakeRuntime({ modules: { '/repo/bad.mts': { source: 'x' } } }), 'bad.mts'),
      isConfig,
    );
  });
});
