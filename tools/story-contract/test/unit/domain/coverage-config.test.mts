import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCoverageConfig } from '../../../src/domain/coverage-config.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

describe('parseCoverageConfig', () => {
  it('is none unless configured, and fills in the defaults', () => {
    assert.equal(parseCoverageConfig(undefined), null);
    assert.equal(parseCoverageConfig(null), null);
    assert.deepEqual(parseCoverageConfig({ include: ['app/**'], storyScript: 's.js' }), {
      root: '.',
      include: ['app/**'],
      exclude: [],
      storyScript: 's.js',
      raw: '.cache/coverage',
      out: 'coverage-e2e',
      decisions: 'coverage-decisions.json',
      jest: null,
      knip: null,
    });
  });

  it('keeps what is given', () => {
    const given = {
      root: '..',
      include: ['app/**/*.ts'],
      exclude: ['**/*.spec.ts'],
      storyScript: 's.js',
      raw: 'raw',
      out: 'out',
      decisions: 'd.json',
      jest: 'coverage/coverage-final.json',
      knip: 'knip.json',
    };
    assert.deepEqual(parseCoverageConfig(given), given);
  });

  it('fails on globs that are missing or not globs', () => {
    assert.throws(
      () => parseCoverageConfig({ storyScript: 's.js' }),
      failsWith('contract.coverage.include must be a list of globs'),
    );
    assert.throws(
      () => parseCoverageConfig({ include: [], storyScript: 's.js' }),
      failsWith('include must be a list of globs'),
    );
    assert.throws(
      () => parseCoverageConfig({ include: ['a'], exclude: [''], storyScript: 's.js' }),
      failsWith('exclude must be a list of globs or left out'),
    );
    assert.throws(() => parseCoverageConfig({ include: ['a'] }), failsWith('storyScript'));
    assert.throws(() => parseCoverageConfig('app/**'), failsWith('contract.coverage must be'));
  });
});
