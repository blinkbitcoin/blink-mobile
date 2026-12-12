import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classify,
  NO_NAMESPACE,
  namespaceProblem,
  overlayOrphans,
  parseNamespaceOverlay,
  type ScenarioFacts,
  variantNamespaces,
} from '../../../src/domain/classify.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { type NamespaceConfig, parseNamespaceConfig } from '../../../src/domain/namespaces.mts';

const CONFIG = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'non-custodial': 'Self-hosted.', 'logged-out': 'None.' },
  overrides: 'o.json',
  rules: [
    { name: 'nc Given', namespaces: 'non-custodial', given: /non-custodial/i },
    { name: 'c Given', namespaces: ['custodial'], given: /(?<!non-)custodial/i },
    { name: 'nc persona', namespaces: 'non-custodial', feature: /^As a non-custodial/ },
    { name: 'onboarding', namespaces: 'logged-out', area: 'onboarding', tag: '@group:welcome' },
    { name: 'card', namespaces: 'custodial', scenario: 'card' },
    { name: 'pin', namespaces: ['non-custodial', 'custodial'], scenario: 'pin' },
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
    const cases: readonly [Partial<ScenarioFacts>, string[], string | null][] = [
      [{ givens: ['my active account is non-custodial'] }, ['non-custodial'], 'rule: nc Given'],
      [
        { givens: ['I am on Home', 'I am logged in to a custodial account'] },
        ['custodial'],
        'rule: c Given',
      ],
      [{ feature: 'As a non-custodial user, I want x' }, ['non-custodial'], 'rule: nc persona'],
      [{ area: 'onboarding', tags: ['@group:welcome-steps'] }, ['logged-out'], 'rule: onboarding'],
      [{ area: 'onboarding' }, ['unclassified'], null],
      [{ tags: ['@group:welcome'] }, ['unclassified'], null],
      [{ scenario: 'Card frozen' }, ['custodial'], 'rule: card'],
      [{ scenario: 'PIN lock' }, ['custodial', 'non-custodial'], 'rule: pin'],
      [{}, ['unclassified'], null],
    ];
    for (const [overrides, namespaces, by] of cases)
      assert.deepEqual(
        byRules(facts(overrides)),
        { namespaces, by, stale: null },
        JSON.stringify(overrides),
      );
  });

  it('makes a scenario nothing classifies invalid when the config requires a namespace', () => {
    const required = parseNamespaceConfig({
      tag: 'account',
      values: { custodial: 'Hosted.', 'non-custodial': 'Self-hosted.' },
      overrides: 'o.json',
      required: true,
      rules: [
        { name: 'custodial tag', namespaces: 'custodial', tag: /^@custodial$/ },
        { name: 'any tag', namespaces: ['custodial', 'non-custodial'], tag: /^@any$/ },
      ],
    }) as NamespaceConfig;
    const byTags = classify(required, new Map());
    // A scenario's own tag classifies it, as a story's does.
    const tagged = byTags(facts({ tags: ['@id:send-001', '@any'] }));
    assert.deepEqual(tagged.namespaces, ['custodial', 'non-custodial']);
    assert.equal(namespaceProblem(tagged, required), null);
    const untagged = byTags(facts());
    assert.match(
      String(namespaceProblem(untagged, required)),
      /nothing says its kind of account: .*\(contract\.namespaces\.required\)/,
    );
    // Not required, or no namespaces at all: an unclassified scenario is reported, not invalid.
    assert.equal(namespaceProblem(untagged, CONFIG), null);
    assert.equal(namespaceProblem(NO_NAMESPACE, null), null);
    assert.throws(
      () =>
        parseNamespaceConfig({ tag: 'a', values: { x: 'X.' }, overrides: 'o', required: 'yes' }),
      failsWith('config', 'required must be true or false'),
    );
  });

  it('gives a variant per namespace, or one in none for a consumer without namespaces', () => {
    assert.deepEqual(variantNamespaces(NO_NAMESPACE), [null]);
    assert.deepEqual(variantNamespaces(byRules(facts({ scenario: 'pin' }))), [
      'custodial',
      'non-custodial',
    ]);
  });

  it('takes the reviewed overlay over the rules, and marks one reviewed against another hash stale', () => {
    const overlay = parseNamespaceOverlay(CONFIG, 'o.json', {
      $comment: 'reviewed',
      scenarios: {
        'send-001--pay': {
          namespaces: ['non-custodial', 'custodial'],
          hash: 'sha256:now',
          why: 'Both alike.',
        },
      },
    });
    assert.deepEqual(overlay.get('send-001--pay'), {
      namespaces: ['custodial', 'non-custodial'],
      hash: 'sha256:now',
      why: 'Both alike.',
    });
    const reviewed = classify(CONFIG, overlay);
    assert.deepEqual(reviewed(facts({ givens: ['a non-custodial account'] })), {
      namespaces: ['custodial', 'non-custodial'],
      by: 'overlay',
      stale: null,
    });
    assert.deepEqual(reviewed(facts({ hash: 'sha256:new' })), {
      namespaces: ['custodial', 'non-custodial'],
      by: 'overlay',
      stale: {
        kind: 'classification',
        entry: "the namespace overlay's send-001--pay",
        was: 'sha256:now',
        now: 'sha256:new',
      },
    });
  });

  it('reads a missing overlay as empty, a reason as optional, and fails on a malformed one', () => {
    assert.equal(parseNamespaceOverlay(CONFIG, 'o.json', null).size, 0);
    assert.equal(parseNamespaceOverlay(CONFIG, 'o.json', {}).size, 0);
    const noWhy = parseNamespaceOverlay(CONFIG, 'o.json', {
      scenarios: { a: { namespaces: 'custodial', hash: 'sha256:x' } },
    });
    assert.equal(noWhy.get('a')?.why, '');
    const cases: readonly [unknown, string][] = [
      [[], 'o.json: the file must be an object'],
      [{ scenarios: [] }, 'o.json: scenarios must be an object'],
      [{ scenarios: { a: 'custodial' } }, 'o.json: a must be an object'],
      [
        { scenarios: { a: { namespaces: ['custodial', 'nope'], hash: 'sha256:x' } } },
        'a.namespaces names no namespace: "nope"',
      ],
      [
        { scenarios: { a: { namespaces: [], hash: 'sha256:x' } } },
        'a.namespaces must name a namespace, or a list of them',
      ],
      [{ scenarios: { a: { namespaces: 'custodial', hash: 'x' } } }, 'a needs the scenario hash'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(
        () => parseNamespaceOverlay(CONFIG, 'o.json', raw),
        failsWith('config', fragment),
        fragment,
      );
  });

  it('lists overlay entries for no scenario', () => {
    const overlay = parseNamespaceOverlay(CONFIG, 'o.json', {
      scenarios: { gone: { namespaces: 'custodial', hash: 'sha256:x' } },
    });
    assert.deepEqual(overlayOrphans(overlay, new Set(['gone'])), []);
    assert.deepEqual(overlayOrphans(overlay, new Set(['here'])), [
      { entry: "the namespace overlay's gone" },
    ]);
  });
});
