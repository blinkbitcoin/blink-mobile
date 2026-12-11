import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scenarioHash, storyHash } from '../../../src/domain/story.mts';
import { story } from '../../support/builders.mts';

describe('story hashes', () => {
  it('hashes what the author wrote, not where it came from', () => {
    const hash = storyHash(story());
    assert.equal(storyHash(story({ origin: { file: 'other.md', line: 99 } })), hash);
    assert.equal(storyHash(story({ group: null })), hash);
    assert.notEqual(storyHash(story({ prose: ['Other prose.'] })), hash);
    assert.notEqual(storyHash(story({ title: 'Other' })), hash);
  });

  it('hashes a scenario by its name and steps', () => {
    const steps = [{ keyword: 'When', text: 'I pay' }];
    const hash = scenarioHash('Pay', steps);
    assert.equal(scenarioHash('Pay', [{ keyword: 'When', text: 'I pay' }]), hash);
    assert.notEqual(scenarioHash('Pay', [{ keyword: 'Then', text: 'I pay' }]), hash);
    assert.notEqual(scenarioHash('Paid', steps), hash);
  });
});
