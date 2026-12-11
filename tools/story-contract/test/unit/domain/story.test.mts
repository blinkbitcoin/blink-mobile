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

  it('counts a step argument only when there is one, so earlier hashes hold', () => {
    const step = { keyword: 'Given', text: 'a table' };
    const hash = scenarioHash('S', [step]);
    assert.equal(hash, scenarioHash('S', [{ ...step, argument: undefined }]));
    const table = { kind: 'dataTable' as const, rows: [['a', 'b']] };
    const doc = { kind: 'docString' as const, content: 'x\ny', mediaType: null };
    const withTable = scenarioHash('S', [{ ...step, argument: table }]);
    const withDoc = scenarioHash('S', [{ ...step, argument: doc }]);
    assert.notEqual(withTable, hash);
    assert.notEqual(withDoc, hash);
    assert.notEqual(withDoc, withTable);
    const otherRows = { ...table, rows: [['a', 'c']] };
    assert.notEqual(scenarioHash('S', [{ ...step, argument: otherRows }]), withTable);
  });
});
