import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  markdownStoriesParser,
  parseArea,
} from '../../../src/adapters/markdown-stories-parser.mts';
import { type ErrorCode, StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes } from '../../../src/domain/text.mts';

const area = (text: string, name = 'send.md') => parseArea({ name, bytes: toBytes(text) });

const GHERKIN = [
  '```gherkin',
  'Feature: As a user, I want to pay, so that I paid.',
  '',
  '  Scenario: Pay',
  '    When I pay',
  '```',
];

const file = (...lines: string[]) => ['# Send', '', 'Area prose.', '', ...lines, ''].join('\n');

const failsWith = (code: ErrorCode, text: string) =>
  assert.throws(
    () => area(text),
    (error: unknown) => error instanceof StoryContractError && error.code === code,
  );

describe('MarkdownStoriesParser', () => {
  it('reads a story with its group, metadata, prose and verbatim gherkin', () => {
    const document = area(
      file(
        '## Feature: Wallets and modes',
        '',
        'Group prose.',
        '',
        '## send-007: Paying',
        '',
        '_Target_',
        '_Alias: Old Pay_',
        '',
        'Line one.',
        '',
        'Line two.',
        '',
        ...GHERKIN,
      ),
    );
    assert.equal(document.area, 'send');
    assert.equal(document.title, 'Send');
    assert.deepEqual(document.stories, [
      {
        id: 'send-007',
        area: 'send',
        title: 'Paying',
        group: { name: 'Wallets and modes', slug: 'wallets-and-modes' },
        metadata: { target: true, alias: 'Old Pay' },
        prose: ['Line one.', '', 'Line two.'],
        gherkin: GHERKIN.slice(1, -1),
        origin: { file: 'send.md', line: 9 },
      },
    ]);
  });

  it('reads stories before any group, without metadata or prose', () => {
    const [first] = area(file('## send-001: Bare', ...GHERKIN)).stories;
    assert.equal(first?.group, null);
    assert.deepEqual(first?.metadata, {});
    assert.deepEqual(first?.prose, []);
  });

  it('ignores ## lines inside a fence', () => {
    const fenced = [
      '```gherkin',
      'Feature: As a user',
      '## not a heading',
      '  Scenario: Pay',
      '```',
    ];
    const [only] = area(file('## send-001: Fenced', ...fenced)).stories;
    assert.deepEqual(only?.gherkin, fenced.slice(1, -1));
  });

  it('keeps a story under the latest group', () => {
    const stories = area(
      file(
        '## Feature: One',
        '## send-001: A',
        ...GHERKIN,
        '## Feature: Two',
        '## send-002: B',
        ...GHERKIN,
      ),
    ).stories;
    assert.deepEqual(
      stories.map((story) => story.group?.slug),
      ['one', 'two'],
    );
  });

  it('fails loudly on every malformed story', () => {
    failsWith('missing-title', ['## send-001: A', ...GHERKIN].join('\n'));
    failsWith('unknown-heading', file('## Notes', ...GHERKIN));
    failsWith('area-mismatch', file('## card-001: A', ...GHERKIN));
    failsWith('missing-gherkin', file('## send-001: A', 'Prose only.'));
    failsWith('multiple-gherkin', file('## send-001: A', ...GHERKIN, ...GHERKIN));
    failsWith('unclosed-gherkin', file('## send-001: A', ...GHERKIN.slice(0, -1)));
    failsWith('trailing-content', file('## send-001: A', ...GHERKIN, 'After.'));
    failsWith('no-stories', file('## Feature: Empty'));
  });

  it('is the StoryParser port', () => {
    const parser = markdownStoriesParser();
    assert.equal(
      parser.parse({ name: 'send.md', bytes: toBytes(file('## send-001: A', ...GHERKIN)) }).stories
        .length,
      1,
    );
  });
});
