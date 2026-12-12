import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { entryTags, featureProblems, treeProblems } from '../../../src/domain/consistency.mts';
import type { ManifestEntry } from '../../../src/domain/manifest.mts';

const entry = (overrides: Partial<ManifestEntry> = {}): ManifestEntry => ({
  id: 'send-001',
  area: 'send',
  group: { name: 'Scanning', slug: 'scanning' },
  title: 'Paying',
  file: 'send/send-001.feature',
  metadata: { target: true },
  tags: [],
  scenarios: [{ name: 'Pay', hash: 'sha256:1' }],
  hash: 'sha256:0',
  shots: ['shots/send-001-1.webp'],
  noShot: null,
  design: null,
  ...overrides,
});

const feature = (overrides = {}) => ({
  name: 'As a user',
  tags: entryTags(entry()),
  scenarios: [{ name: 'Pay', steps: [], hash: 'sha256:1' }],
  ...overrides,
});

describe('entryTags', () => {
  it('derives the tags the import writes from a manifest entry', () => {
    assert.deepEqual(entryTags(entry()), [
      '@id:send-001',
      '@area:send',
      '@group:scanning',
      '@target',
      '@shot:send-001',
    ]);
    assert.deepEqual(
      entryTags(
        entry({ group: null, metadata: {}, shots: [], noShot: { kind: 'failed', reason: 'x' } }),
      ),
      ['@id:send-001', '@area:send', '@no-shot:failed'],
    );
    // The story's own Feature tags follow the import's.
    assert.deepEqual(entryTags(entry({ group: null, metadata: {}, shots: [], tags: ['@any'] })), [
      '@id:send-001',
      '@area:send',
      '@any',
    ]);
  });
});

describe('featureProblems', () => {
  it('finds nothing wrong with a feature that matches its entry', () => {
    assert.deepEqual(featureProblems(entry(), feature()), []);
  });

  it('reports other tags and other scenarios', () => {
    const problems = featureProblems(
      entry(),
      feature({
        tags: ['@id:send-001'],
        scenarios: [{ name: 'Pay', steps: [], hash: 'sha256:2' }],
      }),
    );
    assert.deepEqual(problems, [
      'send/send-001.feature: tags @id:send-001, index.json says @id:send-001 @area:send @group:scanning @target @shot:send-001',
      'send/send-001.feature: scenarios differ from index.json',
    ]);
  });
});

describe('treeProblems', () => {
  const complete = new Set([
    'index.json',
    'source.json',
    'glossary.md',
    'send/send-001.feature',
    'shots/send-001-1.webp',
    'shots/manifest.json',
  ]);

  it('finds nothing wrong with a complete tree, linked shots included', () => {
    assert.deepEqual(treeProblems([entry()], complete), []);
    assert.deepEqual(
      treeProblems([entry({ shots: ['https://github.com/o/r/blob/x/shots/a.webp'] })], complete),
      [],
    );
  });

  it('reports missing files, stray features and ids listed twice', () => {
    const present = new Set(['index.json', 'send/send-001.feature', 'send/send-002.feature']);
    assert.deepEqual(treeProblems([entry(), entry()], present), [
      'missing: source.json',
      'missing: glossary.md',
      'missing: shots/send-001-1.webp',
      'missing: shots/send-001-1.webp',
      'not in index.json: send/send-002.feature',
      'listed twice in index.json: send-001',
    ]);
  });
});
