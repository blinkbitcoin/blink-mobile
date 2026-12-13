import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseContractConfig } from '../../../src/domain/contract-config.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const isConfig = (error: unknown) => error instanceof StoryContractError && error.code === 'config';

describe('parseContractConfig', () => {
  it('fills in the defaults; only the flows directory is required', () => {
    assert.deepEqual(parseContractConfig({ flows: '../flows' }), {
      platform: 'android',
      steps: 'adapter/steps',
      strings: null,
      appMap: null,
      overrides: 'overrides',
      reports: 'reports',
      flows: '../flows',
      fixtureScript: 'adapter/fixtures/run-fixture.js',
      fixtures: null,
      fixtureCatalog: null,
      declinedPatterns: null,
      available: new Set(),
      fixtureFlows: {},
      background: { required: false, setsNamespace: false, givens: new Map() },
      coverage: null,
      run: { command: 'maestro', env: {}, passEnv: [] },
      noShotRules: [],
      llmProviders: ['claude', 'codex', 'agy', 'gemini', 'kimi', 'grok'],
      llmCache: '.cache/llm',
      format: null,
      namespaces: null,
    });
  });

  it('keeps what is given', () => {
    const raw = {
      platform: 'ios',
      available: ['credentials:breez'],
      steps: 's',
      strings: 'strings.mts',
      appMap: 'app-map.mts',
      overrides: 'o',
      reports: 'r',
      flows: 'f',
      fixtureScript: 'x.js',
      fixtures: 'fixtures.mts',
      fixtureCatalog: 'catalog.mts',
      declinedPatterns: 'declined.json',
      fixtureFlows: { account: 'account.yaml' },
      background: { required: false, setsNamespace: false, givens: new Map() },
      coverage: null,
      run: { command: 'm', env: { APP_ID: 'a' }, passEnv: ['URL'] },
      noShots: [{ match: 'BREEZ_API_KEY', requires: 'credentials:breez' }],
      llmProviders: ['codex'],
      llmCache: 'cache',
      format: ['biome', 'format'],
    };
    const { noShots, ...rest } = raw;
    assert.deepEqual(parseContractConfig(raw), {
      ...rest,
      available: new Set(['credentials:breez']),
      noShotRules: noShots,
      namespaces: null,
    });
  });

  it('fails loudly on anything malformed', () => {
    const bad = [
      null,
      {},
      { flows: '' },
      { flows: 'f', strings: '' },
      { flows: 'f', appMap: 1 },
      { flows: 'f', noShots: 'x' },
      { flows: 'f', fixtureFlows: 'x' },
      { flows: 'f', fixtureFlows: { account: '' } },
      { flows: 'f', noShots: [null] },
      { flows: 'f', noShots: [{ match: 'x' }] },
      { flows: 'f', noShots: [{ match: '', requires: 'backend:card' }] },
      { flows: 'f', llmProviders: [] },
      { flows: 'f', llmProviders: 'claude' },
      { flows: 'f', format: [1] },
      { flows: 'f', available: 'credentials:breez' },
      { flows: 'f', available: ['breez'] },
      { flows: 'f', available: ['physical-device:camera'] },
    ];
    for (const raw of bad)
      assert.throws(() => parseContractConfig(raw), isConfig, JSON.stringify(raw));
  });
});
