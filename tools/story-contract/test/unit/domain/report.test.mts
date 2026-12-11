import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildReport,
  normalizeStep,
  type ScenarioOutcome,
  tally,
} from '../../../src/domain/report.mts';
import { outcome } from '../../support/builders.mts';

const pending = (storyId: string, steps: string[]) =>
  outcome({
    storyId,
    status: { kind: 'pending', reason: '' },
    pending: steps.map((step) => ({ step, kind: 'unmatched' as const, detail: '' })),
  });

const named = (storyId: string, namespace: string, classifiedBy: string | null) =>
  outcome({ storyId, slug: 's', namespace, classifiedBy });

const variant = (storyId: string, namespace: string, kind: 'ready' | 'blocked' | 'pending') =>
  outcome({ storyId, namespace, classifiedBy: 'rule: a', status: { kind, reason: '' } });

describe('report model', () => {
  it('counts by namespace, and says what classified the scenarios and which nothing did', () => {
    const report = buildReport([
      named('send-001', 'custodial', 'rule: a'),
      named('send-002', 'custodial', 'overlay'),
      named('send-003', 'logged-out', 'rule: a'),
      named('send-004', 'unclassified', null),
    ]);
    assert.deepEqual(
      report.namespaces.map((item) => [item.area, item.total]),
      [
        ['custodial', 2],
        ['logged-out', 1],
        ['unclassified', 1],
      ],
    );
    assert.deepEqual(report.classification, {
      by: [
        { by: 'rule: a', count: 2 },
        { by: 'overlay', count: 1 },
      ],
      unclassified: ['send-004--s'],
    });
    assert.deepEqual(report.rows[1]?.kind, 'custodial');
    assert.deepEqual(report.rows[1]?.classifiedBy, 'overlay');
    assert.deepEqual(buildReport([outcome()]).namespaces, []);
    assert.deepEqual(buildReport([outcome()]).areaNamespaces, []);
  });

  it('counts a scenario at its worst variant, variants by namespace and area, and lists the ones that differ', () => {
    const report = buildReport([
      variant('send-001', 'custodial', 'ready'),
      variant('send-001', 'non-custodial', 'blocked'),
      variant('send-002', 'custodial', 'ready'),
      variant('send-002', 'non-custodial', 'ready'),
      variant('send-003', 'logged-out', 'pending'),
    ]);
    assert.deepEqual(report.total.counts, {
      ready: 1,
      'device-only': 0,
      blocked: 1,
      pending: 1,
      'needs-review': 0,
      invalid: 0,
    });
    assert.deepEqual(
      [report.total.total, report.variants.total, report.variants.counts.ready],
      [3, 5, 3],
    );
    assert.deepEqual(
      report.areaNamespaces.map((area) => area.namespaces.map((item) => [item.area, item.total])),
      [
        [
          ['custodial', 2],
          ['non-custodial', 2],
          ['logged-out', 1],
        ],
      ],
    );
    assert.deepEqual(report.sameBehaviour, {
      scenarios: 2,
      namespaces: ['custodial', 'non-custodial'],
      differ: [
        {
          flow: 'send-001--pay',
          area: 'send',
          statuses: { custodial: 'ready', 'non-custodial': 'blocked' },
        },
      ],
    });
    assert.deepEqual(report.classification.by, [{ by: 'rule: a', count: 3 }]);
    assert.deepEqual(
      report.rows.map((row) => [row.id, row.kind, row.status]),
      [
        ['send-001', 'custodial', 'ready'],
        ['send-001', 'non-custodial', 'blocked'],
        ['send-002', 'custodial', 'ready'],
        ['send-002', 'non-custodial', 'ready'],
        ['send-003', 'logged-out', 'pending'],
      ],
    );
  });

  it('lists the scenarios held for review once, and the reviewed entries for no scenario', () => {
    const stale = { kind: 'classification' as const, entry: 'e', was: 'sha256:a', now: 'sha256:b' };
    const held = (namespace: string) =>
      outcome({ namespace, stale, status: { kind: 'needs-review', reason: 'r' } });
    const report = buildReport(
      [held('custodial'), held('non-custodial')],
      [{ entry: 'override o.yaml' }],
    );
    assert.deepEqual(report.review, {
      stale: [
        {
          flow: 'send-001--pay',
          namespaces: ['custodial', 'non-custodial'],
          reason:
            'e was reviewed against sha256:a, but the scenario is now sha256:b: review it again and update its hash',
        },
      ],
      orphans: [
        'override o.yaml is for no scenario (renamed or removed upstream?): review it, then move or delete it',
      ],
    });
    assert.equal(report.total.counts['needs-review'], 1);
    assert.deepEqual(report.rows[0]?.reasons, ['r']);
    assert.deepEqual(report.rows[0]?.stale, stale);
    const bare = outcome({ stale, status: { kind: 'needs-review', reason: 'r' } });
    assert.deepEqual(buildReport([bare]).review.stale[0]?.namespaces, []);
  });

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
        [
          'send',
          2,
          { ready: 1, 'device-only': 0, blocked: 0, pending: 1, 'needs-review': 0, invalid: 0 },
        ],
        [
          'home',
          1,
          { ready: 0, 'device-only': 1, blocked: 0, pending: 0, 'needs-review': 0, invalid: 0 },
        ],
      ],
    );
    assert.deepEqual(report.total.counts, {
      ready: 1,
      'device-only': 1,
      blocked: 0,
      pending: 1,
      'needs-review': 0,
      invalid: 0,
    });
    assert.deepEqual(report.patterns, [
      { text: 'When I tap "X"', count: 2, stories: ['send-002'] },
    ]);
    assert.deepEqual(report.unknownTexts, [{ text: 'maria', count: 1, stories: ['send-002'] }]);
    assert.deepEqual(report.unknownScreens, [
      { text: 'screen not in the app map: "Y"', count: 1, stories: ['send-002'] },
    ]);
    assert.deepEqual(report.rows[0], {
      id: 'send-001',
      kind: null,
      area: 'send',
      classifiedBy: null,
      scenario: 'Pay',
      flow: 'send-001--pay',
      status: 'ready',
      reasons: [],
      by: 'library',
      fixture: null,
      stale: null,
    });
    assert.deepEqual(report.rows[2]?.reasons, ['r']);
    assert.deepEqual(report.rows[1]?.reasons, [
      'no step matches: When I tap "A"',
      'd has no plan for: When I tap "B"',
      'text not in app: "maria" (Then I see "maria")',
      'screen not in the app map: "Y" (Given I am on "Y")',
    ]);
    assert.deepEqual(report.unlocks, [
      { text: 'When I tap "X"', count: 2, stories: ['send-002'], weighted: 1 / 3, alone: 0 },
    ]);
    assert.deepEqual(
      report.closest.map((close) => close.total),
      [0, 0, 0],
    );
  });

  it('ranks patterns by the scenarios they would complete, then by frequency, then text', () => {
    const report = buildReport([
      pending('a-001', ['When I c', 'When I b']),
      pending('a-002', ['When I c', 'When I b']),
      pending('a-003', ['When I a']),
      pending('a-004', ['When I d']),
      pending('a-005', ['When I d']),
      pending('a-006', ['When I e', 'When I f', 'When I g']),
      pending('a-007', ['When I e', 'When I f', 'When I g']),
    ]);
    assert.deepEqual(
      report.unlocks.map((item) => item.text),
      ['When I d', 'When I b', 'When I c', 'When I a', 'When I e', 'When I f', 'When I g'],
    );
  });
});
