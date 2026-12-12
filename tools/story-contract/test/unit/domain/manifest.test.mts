import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  manifestEntry,
  parseManifest,
  renderJson,
  renderManifest,
} from '../../../src/domain/manifest.mts';
import { storyHash } from '../../../src/domain/story.mts';
import { story } from '../../support/builders.mts';

describe('manifest', () => {
  const feature = {
    name: 'As a user',
    tags: [],
    scenarios: [{ name: 'Pay', steps: [], hash: 'sha256:1' }],
  };

  it('describes a story, its scenarios, shots and why it has none', () => {
    const entry = manifestEntry({
      story: story({ metadata: { target: true } }),
      feature,
      annotations: { shots: ['send-001-1.webp'], noShot: { kind: 'failed', reason: 'why' } },
      shotLink: (name) => `shots/${name}`,
      tags: ['@custodial'],
    });
    assert.deepEqual(entry, {
      id: 'send-001',
      area: 'send',
      group: { name: 'Scanning', slug: 'scanning' },
      title: 'Paying an invoice',
      file: 'send/send-001.feature',
      metadata: { target: true },
      tags: ['@custodial'],
      scenarios: [{ name: 'Pay', hash: 'sha256:1' }],
      hash: storyHash(story()),
      shots: ['shots/send-001-1.webp'],
      noShot: { kind: 'failed', reason: 'why' },
      design: null,
    });
  });

  it('renders JSON with two-space indent and a final newline', () => {
    assert.equal(renderJson({ a: [1] }), '{\n  "a": [\n    1\n  ]\n}\n');
    assert.equal(renderManifest([]), '{\n  "formatVersion": 1,\n  "stories": []\n}\n');
  });
  it('reads back the entries of an index.json, and refuses another shape', () => {
    assert.deepEqual(parseManifest(renderManifest([])), []);
    assert.throws(
      () => parseManifest('{"formatVersion":1}'),
      (error: unknown) => error instanceof StoryContractError && error.code === 'inconsistent',
    );
  });
});
