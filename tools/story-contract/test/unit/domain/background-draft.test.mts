import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { draftFor, patchArea, withBackground } from '../../../src/domain/background-draft.mts';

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
    });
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
      ['several', null],
      ['several', null],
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
      { line: 3, given: 'I am not logged in' },
      { line: 18, given: 'I am logged in to a custodial account' },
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
