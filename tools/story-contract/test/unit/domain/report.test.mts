import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildReport,
  normalizeStep,
  type ScenarioOutcome,
  tally,
} from '../../../src/domain/report.mts';
import { outcome } from '../../support/builders.mts';

describe('report model', () => {
  it('normalises quoted text', () => {
    assert.equal(
      normalizeStep('When I tap "Send" and "" then "x"'),
      'When I tap "X" and "X" then "X"',
    );
  });

  it('tallies by count, then text, with at most three example stories', () => {
    const hits = ['a', 'b', 'b', 'c', 'c', 'c', 'c'].map((story, index) => ({
      key: index === 0 ? 'rare' : 'common',
      story,
    }));
    hits.push({ key: 'also rare', story: 'd' });
    assert.deepEqual(tally(hits), [
      { text: 'common', count: 6, stories: ['b', 'c'] },
      { text: 'also rare', count: 1, stories: ['d'] },
      { text: 'rare', count: 1, stories: ['a'] },
    ]);
    for (const keys of [
      ['z', 'y', 'x'],
      ['x', 'y', 'z'],
    ])
      assert.deepEqual(
        tally(keys.map((key) => ({ key, story: 's' }))).map((item) => item.text),
        ['x', 'y', 'z'],
      );
    const many = ['a', 'b', 'c', 'd'].map((story) => ({ key: 'k', story }));
    assert.deepEqual(tally(many)[0]?.stories, ['a', 'b', 'c']);
  });

  it('counts statuses by area and groups pending steps', () => {
    const outcomes: ScenarioOutcome[] = [
      outcome({ storyId: 'send-001', status: { kind: 'ready', reason: '' } }),
      outcome({
        storyId: 'send-002',
        status: { kind: 'pending', reason: 'r' },
        pending: [
          { step: 'When I tap "A"', kind: 'unmatched', detail: '' },
          { step: 'When I tap "B"', kind: 'declined', detail: 'd' },
          { step: 'Then I see "maria"', kind: 'unknown-text', detail: 'maria' },
          {
            step: 'Given I am on "Y"',
            kind: 'unknown-screen',
            detail: 'screen not in the app map: "Y"',
          },
        ],
      }),
      outcome({ storyId: 'home-001', area: 'home', status: { kind: 'device-only', reason: 'r' } }),
    ];
    const report = buildReport(outcomes);
    assert.deepEqual(
      report.areas.map((area) => [area.area, area.total, area.counts]),
      [
        ['send', 2, { ready: 1, 'device-only': 0, blocked: 0, pending: 1 }],
        ['home', 1, { ready: 0, 'device-only': 1, blocked: 0, pending: 0 }],
      ],
    );
    assert.deepEqual(report.total.counts, { ready: 1, 'device-only': 1, blocked: 0, pending: 1 });
    assert.deepEqual(report.patterns, [
      { text: 'When I tap "X"', count: 2, stories: ['send-002'] },
    ]);
    assert.deepEqual(report.unknownTexts, [{ text: 'maria', count: 1, stories: ['send-002'] }]);
    assert.deepEqual(report.unknownScreens, [
      { text: 'screen not in the app map: "Y"', count: 1, stories: ['send-002'] },
    ]);
    assert.deepEqual(report.rows[0], {
      id: 'send-001',
      area: 'send',
      scenario: 'Pay',
      flow: 'send-001--pay',
      status: 'ready',
      reason: '',
      by: 'library',
    });
  });
});
