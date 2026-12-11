import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  batchName,
  batchScenarios,
  pendingPatterns,
  planBatches,
} from '../../../src/domain/proposal-batches.mts';
import { outcome } from '../../support/builders.mts';

const pending = (storyId: string, area: string, steps: string[]) =>
  outcome({
    storyId,
    area,
    slug: 's',
    scenario: 'S',
    status: { kind: 'pending', reason: '' },
    pending: steps.map((step) => ({ step, kind: 'unmatched' as const, detail: '' })),
  });

const OUTCOMES = [
  pending('send-001', 'send', ['When I tap "A"', 'When I fly']),
  pending('send-002', 'send', ['When I tap "B"', 'When I tap "A"']),
  pending('home-001', 'home', ['When I tap "C"', 'When I swim', 'When I tap "D"']),
  outcome({
    storyId: 'home-002',
    area: 'home',
    pending: [{ step: 'Then I see "maria"', kind: 'unknown-text', detail: 'maria' }],
  }),
];

describe('proposal batches', () => {
  it('groups the pending lines by pattern, most frequent first, with a few examples each', () => {
    const [tap, fly, swim] = pendingPatterns(OUTCOMES, null, 'frequency');
    assert.deepEqual(tap?.pattern, 'When I tap "X"');
    assert.equal(tap?.count, 5);
    assert.deepEqual(tap?.lines, ['When I tap "A"', 'When I tap "B"', 'When I tap "C"']);
    assert.deepEqual(
      tap?.scenarios.map((scenario) => scenario.key),
      ['send-001--s', 'send-002--s'],
    );
    assert.deepEqual([fly?.pattern, swim?.pattern], ['When I fly', 'When I swim']);
    assert.equal(pendingPatterns(OUTCOMES, null, 'frequency').length, 3);
  });

  it('keeps to one area when asked', () => {
    assert.deepEqual(
      pendingPatterns(OUTCOMES, 'home', 'frequency').map((item) => [item.pattern, item.count]),
      [
        ['When I tap "X"', 2],
        ['When I swim', 1],
      ],
    );
  });

  it('takes the top patterns in batches, each named by its patterns', () => {
    const patterns = pendingPatterns(OUTCOMES, null, 'frequency');
    const batches = planBatches(patterns, { top: 2, size: 1 });
    assert.equal(batches.length, 2);
    assert.match(batches[0]?.name ?? '', /^llm-[0-9a-f]{8}$/);
    assert.equal(batches[0]?.name, batchName(patterns.slice(0, 1)));
    assert.notEqual(batches[0]?.name, batches[1]?.name);
    const [all] = planBatches(patterns, { top: 10, size: 10 });
    assert.deepEqual(
      batchScenarios(all ?? { name: '', patterns: [] }).map((scenario) => scenario.key),
      ['send-001--s', 'send-002--s', 'home-001--s'],
    );
  });

  it('puts the patterns that would complete the most scenarios first, by default', () => {
    const outcomes = [
      pending('send-001', 'send', ['When I tap "A"', 'When I fly']),
      pending('send-002', 'send', ['When I tap "B"', 'When I fly', 'Then I see "C"']),
      pending('send-003', 'send', ['When I swim']),
      pending('send-004', 'send', ['When I swim']),
    ];
    const patterns = pendingPatterns(outcomes, null, 'unlock');
    assert.deepEqual(
      patterns.map((item) => [item.pattern, item.count, item.unlock.toFixed(3)]),
      [
        ['When I swim', 2, '2.000'],
        ['When I fly', 2, '0.833'],
        ['When I tap "X"', 2, '0.833'],
        ['Then I see "X"', 1, '0.333'],
      ],
    );
  });
});
