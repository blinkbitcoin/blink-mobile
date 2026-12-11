import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  type NamespaceConfig,
  type NamespaceRule,
  parseNamespaceConfig,
  variantOf,
} from '../../../src/domain/namespaces.mts';

const VALUES = { custodial: 'A hosted account.', 'logged-out': 'No account yet.' };

const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

describe('parseNamespaceConfig', () => {
  it('is null when the consumer has no namespaces', () => {
    assert.equal(parseNamespaceConfig(undefined), null);
  });

  it('reads the tag, the namespaces with their meaning, the overlay and the rules', () => {
    const config = parseNamespaceConfig({
      tag: 'account',
      values: VALUES,
      overrides: 'adapter/namespaces.overrides.json',
      rules: [
        { name: 'custodial Given', namespaces: 'custodial', given: 'Custodial account (x)' },
        { namespaces: ['logged-out'], feature: /^As a visitor/, area: 'onboarding' },
        { namespaces: ['logged-out', 'custodial'], tag: '@group:card', scenario: 'card' },
      ],
      requires: { custodial: ['backend:accounts'] },
    });
    const { tag, values, overrides, rules, requires } = config as NamespaceConfig;
    assert.deepEqual([...requires], [['custodial', ['backend:accounts']]]);
    assert.deepEqual([tag, overrides], ['account', 'adapter/namespaces.overrides.json']);
    assert.deepEqual([...values], Object.entries(VALUES));
    const [given, feature, tagged] = rules as [NamespaceRule, NamespaceRule, NamespaceRule];
    assert.equal(given.name, 'custodial Given');
    const pattern = given.given as RegExp;
    assert.ok(pattern.test('I am logged in to a CUSTODIAL ACCOUNT (X)'));
    assert.ok(!pattern.test('a custodial account x'));
    assert.deepEqual(
      [feature.name, feature.area, String(feature.feature), feature.given],
      ['rule 2', 'onboarding', '/^As a visitor/', null],
    );
    assert.deepEqual([String(tagged.tag), String(tagged.scenario)], ['/@group:card/i', '/card/i']);
    assert.deepEqual(
      rules.map((rule) => rule.namespaces),
      [['custodial'], ['logged-out'], ['custodial', 'logged-out']],
    );
    const bare = parseNamespaceConfig({ tag: 't', values: VALUES, overrides: 'o' });
    assert.deepEqual([bare?.rules, bare?.requires.size], [[], 0]);
  });

  it('fails on anything malformed, naming it', () => {
    const base = { tag: 'account', values: VALUES, overrides: 'o', rules: [] };
    const cases: readonly [unknown, string][] = [
      [3, 'contract.namespaces must be an object'],
      [{ ...base, values: {} }, 'values must name at least one namespace'],
      [{ ...base, values: { Custodial: 'x' } }, '"Custodial" is not a namespace name'],
      [{ ...base, values: { unclassified: 'x' } }, '"unclassified" is not a namespace name'],
      [
        { ...base, values: { custodial: '' } },
        'values.custodial must say what the namespace means',
      ],
      [{ ...base, rules: {} }, 'rules must be a list'],
      [
        { ...base, rules: [{ namespaces: ['custodial', 'nope'], area: 'a' }] },
        'rules[0].namespaces names no namespace: "nope"',
      ],
      [
        { ...base, rules: [{ namespace: 'custodial', area: 'a' }] },
        'rules[0].namespaces must name a namespace, or a list of them',
      ],
      [{ ...base, rules: [{ namespaces: 'custodial' }] }, 'rules[0] matches nothing'],
      [{ ...base, rules: [{ namespaces: 'custodial', given: 3 }] }, 'rules[0].given must be text'],
      [{ ...base, rules: [{ namespaces: 'custodial', tag: '' }] }, 'rules[0].tag must be text'],
      [{ ...base, requires: { nope: [] } }, 'requires names no namespace: "nope"'],
      [{ ...base, requires: { custodial: 'x' } }, 'requires.custodial must be a list'],
      [{ ...base, requires: { custodial: ['x'] } }, 'requires.custodial: "x" is not a requirement'],
      [{ ...base, tag: '' }, 'tag must be a non-empty string'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(() => parseNamespaceConfig(raw), failsWith(fragment), fragment);
  });

  it('gives each namespace its requirements and a fixture request in it', () => {
    const config = parseNamespaceConfig({
      tag: 'account',
      values: VALUES,
      overrides: 'o',
      requires: { custodial: ['credentials:hosted'] },
    });
    assert.deepEqual(variantOf(config)('custodial'), {
      namespace: 'custodial',
      requirements: [{ kind: 'credentials:hosted', reason: 'the custodial namespace' }],
      fixture: { name: 'account', params: { namespace: 'custodial' } },
    });
    assert.deepEqual(variantOf(config)('logged-out'), {
      namespace: 'logged-out',
      requirements: [],
      fixture: { name: 'account', params: { namespace: 'logged-out' } },
    });
    const none = { requirements: [], fixture: null };
    assert.deepEqual(variantOf(config)('unclassified'), { namespace: 'unclassified', ...none });
    assert.deepEqual(variantOf(config)(null), { namespace: null, ...none });
    assert.deepEqual(variantOf(null)(null), { namespace: null, ...none });
  });

  it('names the variant fixture and its parameter as the config says', () => {
    const config = parseNamespaceConfig({
      tag: 'account',
      values: VALUES,
      overrides: 'o',
      fixture: { name: 'wallet', param: 'kind' },
    });
    assert.deepEqual(variantOf(config)('custodial').fixture, {
      name: 'wallet',
      params: { kind: 'custodial' },
    });
    assert.throws(
      () => parseNamespaceConfig({ tag: 'a', values: VALUES, overrides: 'o', fixture: 'x' }),
      failsWith('fixture must be an object'),
    );
  });
});
