import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser, parseFeature } from '../../../src/adapters/gherkin-parser.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { scenarioHash } from '../../../src/domain/story.mts';

const isInvalid = (error: unknown) =>
  error instanceof StoryContractError && error.code === 'invalid-feature';

/** An outline paying `<amount>`, with the Examples lines given. */
const outline = (examples: string[]) =>
  ['Feature: F', '  Scenario Outline: O', '    When I pay "<amount>"', ...examples, ''].join('\n');

describe('GherkinParser', () => {
  it('reads the tags and scenarios, Rules and Backgrounds included', () => {
    const text = [
      '# comment',
      '@id:a-1 @area:a',
      'Feature: As a user',
      '',
      '  A description.',
      '',
      '  Background:',
      '    Given a wallet',
      '',
      '  Scenario: One',
      '    Given a',
      '    When b',
      '',
      '  Rule: Grouped',
      '    Scenario: Two',
      '      Then c',
      '',
    ].join('\n');
    const feature = parseFeature('a/a-1.feature', text);
    assert.equal(feature.name, 'As a user');
    assert.deepEqual(feature.tags, ['@id:a-1', '@area:a']);
    // Each scenario runs the feature's Background first; a flow without it would test another
    // scenario than the story's.
    const wallet = { keyword: 'Given', text: 'a wallet' };
    const one = [wallet, { keyword: 'Given', text: 'a' }, { keyword: 'When', text: 'b' }];
    const two = [wallet, { keyword: 'Then', text: 'c' }];
    assert.deepEqual(feature.scenarios, [
      { name: 'One', steps: one, hash: scenarioHash('One', one), background: 1 },
      { name: 'Two', steps: two, hash: scenarioHash('Two', two), background: 1 },
    ]);
  });

  it('gives each scenario its Rule’s tags, then its own and its Examples’, not the Feature’s', () => {
    const text = [
      '@custodial',
      'Feature: F',
      '',
      '  @any',
      '  Scenario: Own',
      '    Given a',
      '',
      '  Scenario: None',
      '    Given b',
      '',
      '  @r',
      '  Rule: R',
      '    @s',
      '    Scenario Outline: Row <n>',
      '      Given <n>',
      '',
      '      @e',
      '      Examples:',
      '        | n |',
      '        | 1 |',
      '',
    ].join('\n');
    const feature = parseFeature('f.feature', text);
    assert.deepEqual(feature.tags, ['@custodial']);
    assert.deepEqual(
      feature.scenarios.map((scenario) => [scenario.name, scenario.tags]),
      [
        ['Own', ['@any']],
        ['None', undefined],
        ['Row 1 (n 1)', ['@r', '@s', '@e']],
      ],
    );
  });

  it('runs the feature’s Background, then its Rule’s, before a Rule’s scenarios', () => {
    const text = [
      'Feature: F',
      '  Scenario: Plain',
      '    Then a',
      '  Rule: R',
      '    Background:',
      '      Given in the rule',
      '    Scenario: Ruled',
      '      Then b',
      '',
    ].join('\n');
    const [plain, ruled] = parseFeature('f.feature', text).scenarios;
    assert.deepEqual(plain, {
      name: 'Plain',
      steps: [{ keyword: 'Then', text: 'a' }],
      hash: scenarioHash('Plain', [{ keyword: 'Then', text: 'a' }]),
    });
    assert.deepEqual(
      ruled?.steps.map((step) => step.text),
      ['in the rule', 'b'],
    );
    assert.equal(ruled?.background, 1);
  });

  it('expands a Scenario Outline into one scenario per Examples row, each named by its row', () => {
    const text = [
      'Feature: F',
      '  Background:',
      '    Given I am on <screen>',
      '  Scenario Outline: Pay <amount>',
      '    When I pay "<amount>"',
      '      | to   | amount   |',
      '      | <to> | <amount> |',
      '    Then I see',
      '      """',
      '      Paid <amount>',
      '      """',
      '    Examples:',
      '      | screen | amount | to    |',
      '      | Home   | 10     | alice |',
      '    Examples: More',
      '      | screen | amount | to  |',
      '      | Send   | 20     | bob |',
      '',
    ].join('\n');
    const scenarios = parseFeature('f.feature', text).scenarios;
    assert.deepEqual(
      scenarios.map((scenario) => scenario.name),
      ['Pay 10 (screen Home, amount 10, to alice)', 'Pay 20 (screen Send, amount 20, to bob)'],
    );
    const [first] = scenarios;
    assert.deepEqual(first?.steps, [
      { keyword: 'Given', text: 'I am on Home' },
      {
        keyword: 'When',
        text: 'I pay "10"',
        argument: {
          kind: 'dataTable',
          rows: [
            ['to', 'amount'],
            ['alice', '10'],
          ],
        },
      },
      {
        keyword: 'Then',
        text: 'I see',
        argument: { kind: 'docString', content: 'Paid 10', mediaType: null },
      },
    ]);
    assert.equal(first?.background, 1);
  });

  it('leaves angle brackets in a plain Scenario alone', () => {
    const [scenario] = parseFeature(
      'f.feature',
      'Feature: F\n  Scenario: S\n    Then I see "<b>"\n',
    ).scenarios;
    assert.equal(scenario?.steps[0]?.text, 'I see "<b>"');
  });

  it('fails an outline it cannot expand, never skipping it', () => {
    assert.throws(
      () => parseFeature('f.feature', outline([])),
      (error: unknown) =>
        isInvalid(error) &&
        /f\.feature: "O": a Scenario Outline needs Examples/.test((error as Error).message),
    );
    assert.throws(
      () => parseFeature('f.feature', outline(['    Examples:'])),
      (error: unknown) =>
        isInvalid(error) && /Examples without a header row/.test((error as Error).message),
    );
    assert.throws(
      () => parseFeature('f.feature', outline(['    Examples:', '      | other |', '      | 1 |'])),
      (error: unknown) =>
        isInvalid(error) && /no Examples column fills <amount>/.test((error as Error).message),
    );
  });

  it('passes doc strings and data tables through, and hashes them', () => {
    const text = [
      'Feature: F',
      '  Scenario: S',
      '    Given a note',
      '      ```markdown',
      '      Hello',
      '      ```',
      '    And a doc string without a media type',
      '      """',
      '      Bye',
      '      """',
      '    And a table',
      '      | a | b |',
      '      | 1 | 2 |',
      '',
    ].join('\n');
    const [scenario] = parseFeature('f.feature', text).scenarios;
    assert.deepEqual(
      scenario?.steps.map((step) => step.argument),
      [
        { kind: 'docString', content: 'Hello', mediaType: 'markdown' },
        { kind: 'docString', content: 'Bye', mediaType: null },
        {
          kind: 'dataTable',
          rows: [
            ['a', 'b'],
            ['1', '2'],
          ],
        },
      ],
    );
    assert.equal(scenario?.hash, scenarioHash('S', scenario?.steps ?? []));
  });

  it('fails on text that does not parse, naming the file', () => {
    assert.throws(
      () => parseFeature('x.feature', 'Feature: A\n  Scenario: B\n    Given c\n  @tag\n'),
      (error: unknown) => isInvalid(error) && (error as Error).message.startsWith('x.feature: '),
    );
  });

  it('fails on a file without a Feature', () => {
    assert.throws(() => gherkinParser().parse('x.feature', '# only a comment\n'), isInvalid);
  });
});
