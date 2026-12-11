import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_SHOTS_LIMIT_BYTES, parseImportConfig } from '../../../src/domain/config.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const isConfig = (error: unknown) => error instanceof StoryContractError && error.code === 'config';

describe('parseImportConfig', () => {
  it('fills in the defaults', () => {
    assert.deepEqual(parseImportConfig({ source: { repo: 'o/r', path: 'docs' } }), {
      source: { repo: 'o/r', path: 'docs', ref: 'main' },
      outputDir: '.',
      shotsLimitBytes: DEFAULT_SHOTS_LIMIT_BYTES,
    });
  });

  it('keeps what is given', () => {
    const raw = {
      source: { repo: 'o/r', path: 'docs', ref: 'v1', pages: ['a.md'] },
      outputDir: 'out',
      shotsLimitBytes: 5,
    };
    assert.deepEqual(parseImportConfig(raw), raw);
  });

  it('fails loudly on anything malformed', () => {
    const bad = [
      null,
      'config',
      {},
      { source: { repo: 'o/r' } },
      { source: { repo: '', path: 'docs' } },
      { source: { repo: 'o/r', path: 'docs', pages: 'a.md' } },
      { source: { repo: 'o/r', path: 'docs', pages: [1] } },
      { source: { repo: 'o/r', path: 'docs' }, shotsLimitBytes: 0 },
      { source: { repo: 'o/r', path: 'docs' }, shotsLimitBytes: '5' },
    ];
    for (const raw of bad)
      assert.throws(() => parseImportConfig(raw), isConfig, JSON.stringify(raw));
  });
});
