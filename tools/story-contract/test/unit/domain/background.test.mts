import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backgroundProblem,
  NO_BACKGROUND_RULES,
  parseBackgroundConfig,
} from '../../../src/domain/background.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { parseNamespaceConfig } from '../../../src/domain/namespaces.mts';
import { type Step, scenarioHash } from '../../../src/domain/story.mts';

const NAMESPACES = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'logged-out': 'None.' },
  overrides: 'o.json',
  rules: [
    { name: 'persona', namespaces: ['custodial'], feature: /custodial user/ },
    { name: 'given', namespaces: ['custodial'], given: /custodial account/ },
  ],
});

const scenario = (steps: Step[], background = 0) => ({
  name: 'S',
  steps,
  hash: scenarioHash('S', steps),
  ...(background === 0 ? {} : { background }),
});

const ALL = { required: true, setsNamespace: true, givens: new Map() };
const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

describe('parseBackgroundConfig', () => {
  it('requires nothing unless asked', () => {
    assert.deepEqual(parseBackgroundConfig(undefined, null), NO_BACKGROUND_RULES);
    assert.deepEqual(parseBackgroundConfig({}, null), NO_BACKGROUND_RULES);
    assert.deepEqual(parseBackgroundConfig(ALL, NAMESPACES), ALL);
    assert.deepEqual(
      parseBackgroundConfig({ givens: { custodial: 'I have a custodial account' } }, NAMESPACES)
        .givens,
      new Map([['custodial', 'I have a custodial account']]),
    );
  });

  it('fails on a drafted Given its namespace’s given rule does not put there', () => {
    const cases: [unknown, string][] = [
      [{ custodial: 'I like apples' }, 'is not what a given rule puts in custodial alone'],
      [{ custodial: '' }, "givens.custodial must be the Given's text"],
      [
        { 'logged-out': 'I have a custodial account' },
        'is not what a given rule puts in logged-out',
      ],
      [{ other: 'x' }, '"other" is not a namespace of contract.namespaces'],
    ];
    for (const [givens, fragment] of cases)
      assert.throws(() => parseBackgroundConfig({ givens }, NAMESPACES), failsWith(fragment));
    assert.throws(
      () => parseBackgroundConfig({ givens: { custodial: 'x' } }, null),
      failsWith('is not a namespace'),
    );
  });

  it('fails on a flag that is not a boolean, or setsNamespace without namespaces', () => {
    assert.throws(
      () => parseBackgroundConfig({ required: 'yes' }, null),
      failsWith('required must be true or false'),
    );
    assert.throws(
      () => parseBackgroundConfig({ setsNamespace: true }, null),
      failsWith('needs contract.namespaces'),
    );
  });
});

describe('backgroundProblem', () => {
  const custodial = { keyword: 'Given', text: 'I am logged in to a custodial account' };
  const tap = { keyword: 'When', text: 'I tap "Send"' };

  it('passes a story whose Background sets the kind of account by a Given rule', () => {
    assert.equal(backgroundProblem(scenario([custodial, tap], 1), ALL, NAMESPACES), null);
    assert.equal(backgroundProblem(scenario([tap]), NO_BACKGROUND_RULES, NAMESPACES), null);
  });

  it('fails a story without a Background when one is required', () => {
    assert.match(
      backgroundProblem(
        scenario([custodial, tap]),
        { required: true, setsNamespace: false, givens: new Map() },
        null,
      ) ?? '',
      /^the story has no Background, which every story needs/,
    );
  });

  it('fails a Background with no Given a namespace rule recognises, wherever else the account is set', () => {
    const elsewhere = scenario([{ keyword: 'Given', text: 'a wallet' }, custodial], 1);
    assert.match(
      backgroundProblem(
        elsewhere,
        { required: false, setsNamespace: true, givens: new Map() },
        NAMESPACES,
      ) ?? '',
      /^its Background has no Given that sets the kind of account/,
    );
    const andGiven = scenario(
      [
        { keyword: 'Given', text: 'a wallet' },
        { keyword: 'And', text: 'a custodial account' },
      ],
      2,
    );
    assert.equal(backgroundProblem(andGiven, ALL, NAMESPACES), null);
    const whenInBackground = scenario([{ keyword: 'When', text: 'a custodial account opens' }], 1);
    assert.notEqual(backgroundProblem(whenInBackground, ALL, NAMESPACES), null);
    assert.equal(
      backgroundProblem(
        scenario([tap]),
        { required: false, setsNamespace: true, givens: new Map() },
        null,
      ),
      null,
    );
    assert.notEqual(
      backgroundProblem(
        scenario([custodial]),
        { required: false, setsNamespace: true, givens: new Map() },
        NAMESPACES,
      ),
      null,
      'no Background sets nothing, even with the account set in the scenario',
    );
  });
});
