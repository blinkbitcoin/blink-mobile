import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser, parseFeature } from '../../../src/adapters/gherkin-parser.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { scenarioHash } from '../../../src/domain/story.mts';

const isInvalid = (error: unknown) =>
  error instanceof StoryContractError && error.code === 'invalid-feature';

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
    const steps = [
      { keyword: 'Given', text: 'a' },
      { keyword: 'When', text: 'b' },
    ];
    assert.deepEqual(feature.scenarios, [
      { name: 'One', steps, hash: scenarioHash('One', steps) },
      {
        name: 'Two',
        steps: [{ keyword: 'Then', text: 'c' }],
        hash: scenarioHash('Two', [{ keyword: 'Then', text: 'c' }]),
      },
    ]);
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
