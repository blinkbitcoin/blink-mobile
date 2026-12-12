import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type BackgroundsReport,
  markdownBackgrounds,
} from '../../../src/adapters/markdown-backgrounds.mts';

const REPORT: BackgroundsReport = {
  repo: 'o/stories',
  sha: 'abcdef0123456789',
  out: 'user-stories/.cache/backgrounds',
  drafts: [
    { id: 'a-1', kind: 'valid', namespaces: ['custodial'], given: null, rules: [] },
    { id: 'a-2', kind: 'drafted', namespaces: ['custodial'], given: 'I am logged in', rules: [] },
    { id: 'a-3', kind: 'drafted', namespaces: ['custodial'], given: 'I am logged in', rules: [] },
    {
      id: 'a-4',
      kind: 'drafted',
      namespaces: ['logged-out'],
      given: 'I am not logged in',
      rules: [],
    },
    {
      id: 'a-5',
      kind: 'drafted',
      namespaces: ['logged-out'],
      given: 'I am not logged in',
      rules: [],
    },
    {
      id: 'a-6',
      kind: 'rules',
      namespaces: ['custodial', 'logged-out'],
      given: null,
      rules: [
        { namespace: 'custodial', given: 'I am logged in' },
        { namespace: 'logged-out', given: 'I am not logged in' },
      ],
    },
    { id: 'a-7', kind: 'unclassified', namespaces: ['unclassified'], given: null, rules: [] },
    { id: 'a-8', kind: 'no-given', namespaces: ['other'], given: null, rules: [] },
  ],
  rejected: [{ id: 'a-5', reason: 'it does not parse' }],
  written: ['a.md'],
  before: { invalid: 7, ready: 1 },
  after: { invalid: 3, ready: 2, pending: 3 },
};

describe('markdownBackgrounds', () => {
  it('summarises, says what the drafts change, and lists what is left to the author', () => {
    const text = markdownBackgrounds(REPORT);
    assert.match(
      text,
      /against o\/stories at abcdef012345, into the area files in `user-stories\/\.cache\/backgrounds`/,
    );
    assert.match(text, /\| Drafted \| 4 \|/);
    assert.match(text, /\| Drafted, but the check rejected it \| 1 \|/);
    assert.match(text, /\| ready \| 1 \| 2 \|\n\| pending \| 0 \| 3 \|/);
    assert.doesNotMatch(text, /\| blocked \|/);
    assert.match(
      text,
      /## Drafted \(3\)\n\n### Given I am logged in \(2\)\n\na-2, a-3\n\n### Given I am not logged in \(1\)\n\na-4\n/,
    );
    assert.match(
      text,
      /## Drafted as a Rule per kind of account \(1\)\n\n.*\n\n- a-6: custodial, logged-out/,
    );
    assert.match(text, /## A scenario nothing classifies \(1\)\n\n.*\n\n- a-7/);
    assert.match(
      text,
      /## No Given configured for its kind of account \(1\)\n\n.*\n\n- a-8: other/,
    );
    assert.match(text, /## Rejected \(1\)\n\n.*\n\n- a-5: it does not parse\n$/);
  });

  it('leaves out the sections with nothing in them', () => {
    const text = markdownBackgrounds({
      ...REPORT,
      drafts: REPORT.drafts.slice(0, 2),
      rejected: [],
    });
    assert.doesNotMatch(text, /## Rejected|## Drafted as a Rule|## A scenario nothing/);
  });
});
