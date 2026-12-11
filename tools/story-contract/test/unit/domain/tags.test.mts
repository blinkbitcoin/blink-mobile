import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { storyTags } from '../../../src/domain/tags.mts';
import { story } from '../../support/builders.mts';

describe('storyTags', () => {
  it('tags id, area, group, metadata, shot and no-shot in a fixed order', () => {
    const tags = storyTags(story({ metadata: { target: true, alias: 'Old Name' } }), {
      shots: ['send-001-1.webp'],
      noShot: { kind: 'Failed', reason: 'why' },
    });
    assert.deepEqual(tags, [
      '@id:send-001',
      '@area:send',
      '@group:scanning',
      '@target',
      '@alias:old-name',
      '@shot:send-001',
      '@no-shot:failed',
    ]);
  });

  it('leaves out what a story does not have', () => {
    assert.deepEqual(storyTags(story({ group: null }), { shots: [], noShot: null }), [
      '@id:send-001',
      '@area:send',
    ]);
  });
});
