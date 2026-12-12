import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  draftFor,
  patchArea,
  scenarioBlocks,
  withBackground,
  withRules,
} from '../../../src/domain/background-draft.mts';

const GIVENS = new Map([
  ['custodial', 'I am logged in to a custodial account'],
  ['logged-out', 'I am not logged in'],
]);

const story = (...scenarios: [string[], boolean][]) => ({
  id: 'send-001',
  scenarios: scenarios.map(([namespaces, invalid]) => ({ namespaces, invalid })),
});

describe('draftFor', () => {
  it('drafts the Given of the one namespace every scenario runs in', () => {
    assert.deepEqual(draftFor(story([['custodial'], true], [['custodial'], true]), GIVENS), {
      id: 'send-001',
      kind: 'drafted',
      namespaces: ['custodial'],
      given: 'I am logged in to a custodial account',
      rules: [],
    });
  });

  it('drafts a Rule per namespace for a story whose scenarios run in several', () => {
    assert.deepEqual(
      draftFor(story([['custodial'], true], [['logged-out', 'custodial'], true]), GIVENS),
      {
        id: 'send-001',
        kind: 'rules',
        namespaces: ['custodial', 'logged-out'],
        given: null,
        rules: [
          { namespace: 'custodial', given: 'I am logged in to a custodial account' },
          { namespace: 'logged-out', given: 'I am not logged in' },
        ],
      },
    );
  });

  it('leaves the rest to the author, saying why', () => {
    const kinds = [
      story([['custodial'], false]),
      story([['custodial'], true], [['logged-out'], true]),
      story([['custodial', 'logged-out'], true]),
      story([['custodial'], true], [['unclassified'], true]),
      story([['non-custodial'], true]),
      story(),
    ].map((input) => {
      const draft = draftFor(input, GIVENS);
      return [draft.kind, draft.given];
    });
    assert.deepEqual(kinds, [
      ['valid', null],
      ['rules', null],
      ['rules', null],
      ['unclassified', null],
      ['no-given', null],
      ['valid', null],
    ]);
  });
});

describe('withBackground', () => {
  it('adds a Background before the first scenario, indented as it is', () => {
    assert.deepEqual(
      withBackground(
        [
          'Feature: As a user, I want x.',
          '',
          '  A description.',
          '',
          '  @tag',
          '  Scenario: S',
          '    When I go',
        ],
        'I am not logged in',
      ),
      [
        'Feature: As a user, I want x.',
        '',
        '  A description.',
        '',
        '  Background:',
        '    Given I am not logged in',
        '',
        '  @tag',
        '  Scenario: S',
        '    When I go',
      ],
    );
  });

  it('puts the Given first in a Background the story has', () => {
    assert.deepEqual(
      withBackground(
        ['Feature: F', '  Background:', '    Given a wallet', '  Scenario: S'],
        'I am not logged in',
      ),
      [
        'Feature: F',
        '  Background:',
        '    Given I am not logged in',
        '    Given a wallet',
        '  Scenario: S',
      ],
    );
  });

  it('adds one at the end of a Feature with no scenario', () => {
    assert.deepEqual(withBackground(['Feature: F'], 'x'), [
      'Feature: F',
      '  Background:',
      '    Given x',
      '',
    ]);
  });
});

describe('patchArea', () => {
  it('drafts each patched story into its gherkin block, and leaves the rest as it is', () => {
    const text = [
      '# Send',
      '',
      '## send-001: One',
      '',
      '```gherkin',
      'Feature: F1',
      '',
      '  Scenario: S1',
      '```',
      '',
      '## send-002: Two',
      '',
      '```gherkin',
      'Feature: F2',
      '  Scenario: S2',
      '```',
      '',
      '## send-003: Three',
      '',
      '```gherkin',
      'Feature: F3',
      '  Scenario: S3',
      '```',
      '',
    ].join('\n');
    const patched = patchArea(text, [
      {
        line: 3,
        gherkin: withBackground(['Feature: F1', '', '  Scenario: S1'], 'I am not logged in'),
      },
      {
        line: 18,
        gherkin: withBackground(
          ['Feature: F3', '  Scenario: S3'],
          'I am logged in to a custodial account',
        ),
      },
    ]);
    assert.equal(
      patched,
      [
        '# Send',
        '',
        '## send-001: One',
        '',
        '```gherkin',
        'Feature: F1',
        '',
        '  Background:',
        '    Given I am not logged in',
        '',
        '  Scenario: S1',
        '```',
        '',
        '## send-002: Two',
        '',
        '```gherkin',
        'Feature: F2',
        '  Scenario: S2',
        '```',
        '',
        '## send-003: Three',
        '',
        '```gherkin',
        'Feature: F3',
        '  Background:',
        '    Given I am logged in to a custodial account',
        '',
        '  Scenario: S3',
        '```',
        '',
      ].join('\n'),
    );
  });
});

describe('scenarioBlocks', () => {
  it('splits a story into its header and its scenarios, each with the tags above it', () => {
    assert.deepEqual(
      scenarioBlocks([
        'Feature: F',
        '  Background:',
        '    Given a wallet',
        '',
        '  @a',
        '  @b',
        '  Scenario: One',
        '    When I go',
        '',
        '  Scenario Outline: Two <n>',
        '    When I pay <n>',
        '    Examples:',
        '      | n |',
        '      | 1 |',
      ]),
      {
        header: ['Feature: F', '  Background:', '    Given a wallet', ''],
        scenarios: [
          ['  @a', '  @b', '  Scenario: One', '    When I go', ''],
          [
            '  Scenario Outline: Two <n>',
            '    When I pay <n>',
            '    Examples:',
            '      | n |',
            '      | 1 |',
          ],
        ],
      },
    );
    assert.deepEqual(scenarioBlocks(['Feature: F']), { header: ['Feature: F'], scenarios: [] });
    assert.equal(scenarioBlocks(['Feature: F', '  Rule: R', '    Scenario: S']), null);
  });
});

describe('withRules', () => {
  it('puts each scenario under the Rule of each namespace it runs in, naming which', () => {
    const blocks = {
      header: ['Feature: F', '', '  About it.', ''],
      scenarios: [
        ['  Scenario: Shared', '    When I go', '', '    Then I am there', ''],
        ['  @only', '  Scenario Outline: Hosted <n>', '    When I pay <n>'],
      ],
    };
    assert.deepEqual(
      withRules(
        blocks,
        [['custodial', 'logged-out'], ['custodial']],
        [
          { namespace: 'custodial', given: 'I am logged in to a custodial account' },
          { namespace: 'logged-out', given: 'I am not logged in' },
        ],
      ),
      [
        'Feature: F',
        '',
        '  About it.',
        '',
        '  Rule: custodial',
        '',
        '    Background:',
        '      Given I am logged in to a custodial account',
        '',
        '    Scenario: Shared (custodial)',
        '      When I go',
        '',
        '      Then I am there',
        '',
        '    @only',
        '    Scenario Outline: Hosted <n> (custodial)',
        '      When I pay <n>',
        '',
        '  Rule: logged-out',
        '',
        '    Background:',
        '      Given I am not logged in',
        '',
        '    Scenario: Shared (logged-out)',
        '      When I go',
        '',
        '      Then I am there',
      ],
    );
    assert.deepEqual(withRules({ header: ['Feature: F'], scenarios: [] }, [], []), ['Feature: F']);
  });
});
