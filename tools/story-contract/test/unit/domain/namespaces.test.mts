import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  type NamespaceConfig,
  type NamespaceRule,
  parseNamespaceConfig,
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
        { name: 'custodial Given', namespace: 'custodial', given: 'Custodial account (x)' },
        { namespace: 'logged-out', feature: /^As a visitor/, area: 'onboarding' },
        { namespace: 'custodial', tag: '@group:card', scenario: 'card' },
      ],
    });
    const { tag, values, overrides, rules } = config as NamespaceConfig;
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
    assert.deepEqual(parseNamespaceConfig({ tag: 't', values: VALUES, overrides: 'o' })?.rules, []);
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
        { ...base, rules: [{ namespace: 'nope', area: 'a' }] },
        'rules[0] names no namespace: "nope"',
      ],
      [{ ...base, rules: [{ namespace: 'custodial' }] }, 'rules[0] matches nothing'],
      [{ ...base, rules: [{ namespace: 'custodial', given: 3 }] }, 'rules[0].given must be text'],
      [{ ...base, rules: [{ namespace: 'custodial', tag: '' }] }, 'rules[0].tag must be text'],
      [{ ...base, tag: '' }, 'tag must be a non-empty string'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(() => parseNamespaceConfig(raw), failsWith(fragment), fragment);
  });
});
