import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertOverlayUsed,
  classify,
  parseNamespaceOverlay,
  type ScenarioFacts,
} from '../../../src/domain/classify.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { type NamespaceConfig, parseNamespaceConfig } from '../../../src/domain/namespaces.mts';

const CONFIG = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'non-custodial': 'Self-hosted.', 'logged-out': 'None.' },
  overrides: 'o.json',
  rules: [
    { name: 'nc Given', namespace: 'non-custodial', given: /non-custodial/i },
    { name: 'c Given', namespace: 'custodial', given: /(?<!non-)custodial/i },
    { name: 'nc persona', namespace: 'non-custodial', feature: /^As a non-custodial/ },
    { name: 'onboarding', namespace: 'logged-out', area: 'onboarding', tag: '@group:welcome' },
    { name: 'card', namespace: 'custodial', scenario: 'card' },
  ],
}) as NamespaceConfig;

const facts = (overrides: Partial<ScenarioFacts> = {}): ScenarioFacts => ({
  key: 'send-001--pay',
  hash: 'sha256:now',
  area: 'send',
  tags: ['@id:send-001', '@area:send'],
  feature: 'As a Blink user, I want to pay',
  scenario: 'Pay',
  givens: [],
  ...overrides,
});

const failsWith = (code: string, fragment: string) => (error: unknown) =>
  error instanceof StoryContractError && error.code === code && error.message.includes(fragment);

describe('classify', () => {
  const byRules = classify(CONFIG, new Map());

  it('takes the first rule whose every field matches', () => {
    const cases: readonly [Partial<ScenarioFacts>, string | null, string | null][] = [
      [{ givens: ['my active account is non-custodial'] }, 'non-custodial', 'rule: nc Given'],
      [
        { givens: ['I am on Home', 'I am logged in to a custodial account'] },
        'custodial',
        'rule: c Given',
      ],
      [{ feature: 'As a non-custodial user, I want x' }, 'non-custodial', 'rule: nc persona'],
      [{ area: 'onboarding', tags: ['@group:welcome-steps'] }, 'logged-out', 'rule: onboarding'],
      [{ area: 'onboarding' }, 'unclassified', null],
      [{ tags: ['@group:welcome'] }, 'unclassified', null],
      [{ scenario: 'Card frozen' }, 'custodial', 'rule: card'],
      [{}, 'unclassified', null],
    ];
    for (const [overrides, namespace, by] of cases)
      assert.deepEqual(byRules(facts(overrides)), { namespace, by }, JSON.stringify(overrides));
  });

  it('takes the reviewed overlay over the rules, and fails on one reviewed against another hash', () => {
    const overlay = parseNamespaceOverlay(CONFIG, 'o.json', {
      $comment: 'reviewed',
      scenarios: {
        'send-001--pay': { namespace: 'logged-out', hash: 'sha256:now', why: 'Before login.' },
      },
    });
    assert.deepEqual(overlay.get('send-001--pay'), {
      namespace: 'logged-out',
      hash: 'sha256:now',
      why: 'Before login.',
    });
    const reviewed = classify(CONFIG, overlay);
    assert.deepEqual(reviewed(facts({ givens: ['a custodial account'] })), {
      namespace: 'logged-out',
      by: 'overlay',
    });
    assert.throws(
      () => reviewed(facts({ hash: 'sha256:new' })),
      failsWith(
        'stale-override',
        "the namespace overlay's send-001--pay was reviewed against sha256:now, but the scenario is now sha256:new",
      ),
    );
  });

  it('reads a missing overlay as empty, a reason as optional, and fails on a malformed one', () => {
    assert.equal(parseNamespaceOverlay(CONFIG, 'o.json', null).size, 0);
    assert.equal(parseNamespaceOverlay(CONFIG, 'o.json', {}).size, 0);
    const noWhy = parseNamespaceOverlay(CONFIG, 'o.json', {
      scenarios: { a: { namespace: 'custodial', hash: 'sha256:x' } },
    });
    assert.equal(noWhy.get('a')?.why, '');
    const cases: readonly [unknown, string][] = [
      [[], 'o.json: the file must be an object'],
      [{ scenarios: [] }, 'o.json: scenarios must be an object'],
      [{ scenarios: { a: 'custodial' } }, 'o.json: a must be an object'],
      [
        { scenarios: { a: { namespace: 'nope', hash: 'sha256:x' } } },
        'a names no namespace: "nope"',
      ],
      [{ scenarios: { a: { namespace: 'custodial', hash: 'x' } } }, 'a needs the scenario hash'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(
        () => parseNamespaceOverlay(CONFIG, 'o.json', raw),
        failsWith('config', fragment),
        fragment,
      );
  });

  it('fails on overlay entries for no scenario', () => {
    const overlay = parseNamespaceOverlay(CONFIG, 'o.json', {
      scenarios: { gone: { namespace: 'custodial', hash: 'sha256:x' } },
    });
    assertOverlayUsed(overlay, new Set(['gone']));
    assert.throws(
      () => assertOverlayUsed(overlay, new Set(['here'])),
      failsWith('invalid-override', 'classifies no such scenario (renamed or removed?):\n  gone'),
    );
  });
});
