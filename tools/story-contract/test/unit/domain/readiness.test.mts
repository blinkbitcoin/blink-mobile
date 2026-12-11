import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  closestToReady,
  missingPieces,
  missingSteps,
  unlocks,
} from '../../../src/domain/readiness.mts';
import type { PendingStep } from '../../../src/domain/resolution.mts';
import { outcome } from '../../support/builders.mts';

const unmatched = (step: string): PendingStep => ({ step, kind: 'unmatched', detail: '' });

const pending = (storyId: string, steps: readonly PendingStep[]) =>
  outcome({ storyId, slug: 's', status: { kind: 'pending', reason: '' }, pending: steps });

const OUTCOMES = [
  pending('send-001', [unmatched('When I tap "A"')]),
  pending('send-002', [unmatched('When I tap "B"')]),
  pending('send-003', [
    unmatched('When I tap "A"'),
    { step: 'Then I see "maria"', kind: 'unknown-text', detail: 'maria' },
    { step: 'Then I see "maria"', kind: 'unknown-text', detail: 'jo' },
  ]),
  pending('send-004', [
    unmatched('When I fly'),
    { step: 'When I tap "C"', kind: 'declined', detail: 'd' },
    { step: 'Given I am on "Y"', kind: 'unknown-screen', detail: 'screen not in the app map: "Y"' },
    unmatched('Then I land'),
  ]),
  outcome({ storyId: 'send-005' }),
];

describe('readiness', () => {
  it('names what holds a scenario back once each, and counts its missing step lines', () => {
    const [, , both, many] = OUTCOMES;
    assert.deepEqual(
      missingPieces(
        outcome({
          pending: [
            { step: 'When I open Settings', kind: 'mid-scenario', detail: 'moved' },
            { step: 'Then no "Mode"', kind: 'unproven-absence', detail: 'unproven' },
          ],
        }),
      ),
      ['moved', 'unproven'],
    );
    assert.deepEqual(missingPieces(both ?? outcome()), [
      'When I tap "X"',
      'text not in app: maria',
      'text not in app: jo',
    ]);
    assert.equal(missingSteps(both ?? outcome()), 2);
    assert.deepEqual(missingPieces(many ?? outcome()), [
      'When I fly',
      'When I tap "X"',
      'screen not in the app map: "Y"',
      'Then I land',
    ]);
  });

  it('weighs a pattern by the scenarios it would complete, each 1/n of its pieces', () => {
    const scores = unlocks(OUTCOMES);
    assert.deepEqual(scores.get('When I tap "X"'), { weighted: 2 + 1 / 3 + 1 / 4, alone: 2 });
    assert.deepEqual(scores.get('When I fly'), { weighted: 1 / 4, alone: 0 });
    assert.equal(scores.has('text not in app: maria'), false);
    assert.equal(scores.has('screen not in the app map: "Y"'), false);
  });

  it('groups the scenarios one to three steps from ready by what they miss', () => {
    assert.deepEqual(closestToReady(OUTCOMES), [
      {
        steps: 1,
        total: 2,
        groups: [{ missing: 'When I tap "X"', scenarios: ['send-001--s', 'send-002--s'] }],
      },
      {
        steps: 2,
        total: 1,
        groups: [
          {
            missing: 'When I tap "X" + text not in app: jo + text not in app: maria',
            scenarios: ['send-003--s'],
          },
        ],
      },
      { steps: 3, total: 0, groups: [] },
    ]);
  });

  it('puts the larger group first, then the one missing the lower pieces', () => {
    const [close] = closestToReady([
      pending('a-001', [unmatched('When I b')]),
      pending('a-002', [unmatched('When I a')]),
      pending('a-003', [unmatched('When I c')]),
      pending('a-004', [unmatched('When I c')]),
    ]);
    assert.deepEqual(
      close?.groups.map((group) => group.missing),
      ['When I c', 'When I a', 'When I b'],
    );
  });
});
