import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { featurePath, isImportOwned, shotPath, upstreamPath } from '../../../src/domain/layout.mts';

describe('layout', () => {
  it('places features by area and id, and upstream files and shots in their folders', () => {
    assert.equal(featurePath({ area: 'send', id: 'send-001' }), 'send/send-001.feature');
    assert.equal(upstreamPath('no_shots.json'), 'upstream/no_shots.json');
    assert.equal(shotPath('send-001-1.webp'), 'shots/send-001-1.webp');
  });

  it('owns only what an import writes', () => {
    const owned = [
      'send/send-001.feature',
      'index.json',
      'source.json',
      'glossary.md',
      'upstream/decisions.json',
      'shots/x.webp',
    ];
    const foreign = [
      'story-contract.config.mts',
      'adapter/steps/tap.mts',
      'reports/status.md',
      'send/notes.md',
      'a/b/c.feature',
    ];
    assert.deepEqual(owned.filter(isImportOwned), owned);
    assert.deepEqual(foreign.filter(isImportOwned), []);
  });
});
