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
    assert.equal(loaded.contract, null);
  });

  it('makes the contract paths absolute, relative to the module', async () => {
    const runtime = fakeRuntime({
      modules: {
        '/repo/user-stories/c.mts': {
          source: { repo: 'o/r', path: 'docs' },
          contract: {
            flows: '../.maestro/stories',
            strings: '../app/en.ts',
            appMap: 'adapter/app-map.mts',
            fixtures: 'adapter/fixtures/index.mts',
            fixtureCatalog: 'adapter/fixtures/catalog.mts',
            declinedPatterns: 'adapter/steps/declined.json',
            fixtureFlows: { account: 'adapter/fixtures/account.yaml' },
          },
        },
        '/repo/user-stories/n.mts': {
          source: { repo: 'o/r', path: 'docs' },
          contract: {
            flows: 'f',
            namespaces: { tag: 'account', values: { any: 'All.' }, overrides: 'ns.json' },
          },
        },
      },
    });
    const covered = fakeRuntime({
      modules: {
        '/repo/user-stories/v.mts': {
          source: { repo: 'o/r', path: 'docs' },
          contract: {
            flows: 'f',
            coverage: {
              root: '..',
              include: ['app/**'],
              storyScript: 's.js',
              jest: '../coverage/coverage-final.json',
            },
          },
        },
      },
    });
    assert.deepEqual((await loadConfig(covered, 'user-stories/v.mts')).contract?.coverage, {
      root: '/repo',
      include: ['app/**'],
      exclude: [],
      storyScript: '/repo/user-stories/s.js',
      raw: '/repo/user-stories/.cache/coverage',
      out: '/repo/user-stories/coverage-e2e',
      decisions: '/repo/user-stories/coverage-decisions.json',
      jest: '/repo/coverage/coverage-final.json',
      knip: null,
    });
    const namespaced = await loadConfig(runtime, 'user-stories/n.mts');
    assert.equal(namespaced.contract?.namespaces?.overrides, '/repo/user-stories/ns.json');
    const { contract } = await loadConfig(runtime, 'user-stories/c.mts');
    assert.deepEqual(contract, {
      platform: 'android',
      available: new Set(),
      steps: '/repo/user-stories/adapter/steps',
      strings: '/repo/app/en.ts',
      appMap: '/repo/user-stories/adapter/app-map.mts',
      overrides: '/repo/user-stories/overrides',
      reports: '/repo/user-stories/reports',
      flows: '/repo/.maestro/stories',
      fixtureScript: '/repo/user-stories/adapter/fixtures/run-fixture.js',
      fixtures: '/repo/user-stories/adapter/fixtures/index.mts',
      fixtureCatalog: '/repo/user-stories/adapter/fixtures/catalog.mts',
      declinedPatterns: '/repo/user-stories/adapter/steps/declined.json',
      fixtureFlows: { account: '/repo/user-stories/adapter/fixtures/account.yaml' },
      background: { required: false, setsNamespace: false, givens: new Map() },
      coverage: null,
      run: { command: 'maestro', env: {}, passEnv: [] },
      noShotRules: [],
      llmProviders: ['claude', 'codex', 'agy', 'gemini', 'kimi', 'grok'],
      llmCache: '/repo/user-stories/.cache/llm',
      format: null,
      namespaces: null,
    });
    const none = fakeRuntime({
      modules: {
        '/repo/c.mts': { source: { repo: 'o/r', path: 'docs' }, contract: { flows: 'f' } },
      },
    });
    assert.equal((await loadConfig(none, 'c.mts')).contract?.strings, null);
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
