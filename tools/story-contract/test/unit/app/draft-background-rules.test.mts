import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { markdownStoriesParser } from '../../../src/adapters/markdown-stories-parser.mts';
import { draftBackgrounds } from '../../../src/app/draft-backgrounds.mts';
import type { StoryScenarios } from '../../../src/app/read-stories.mts';
import { resolvePlans } from '../../../src/app/resolve-plans.mts';
import { type BackgroundConfig, backgroundProblem } from '../../../src/domain/background.mts';
import { classify } from '../../../src/domain/classify.mts';
import { scenarioSlugs } from '../../../src/domain/flows.mts';
import type { ManifestEntry } from '../../../src/domain/manifest.mts';
import {
  type NamespaceConfig,
  parseNamespaceConfig,
  variantOf,
} from '../../../src/domain/namespaces.mts';
import type { ScenarioOutcome } from '../../../src/domain/outcome.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import { fixtureResolveDeps } from '../../support/contract.mts';
import { FIXTURE_SHA, fixtureSnapshot, memoryFileSystem } from '../../support/fakes.mts';

/*
 * Stories whose scenarios run in more than one namespace: drafted as a Rule per namespace,
 * and rejected when that cannot be done right.
 */

const NAMESPACES = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'logged-out': 'None.' },
  overrides: 'o.json',
  rules: [
    { name: 'out', namespaces: ['logged-out'], given: /not logged in/ },
    { name: 'in', namespaces: ['custodial'], given: /custodial account/ },
  ],
}) as NamespaceConfig;

const BACKGROUND: BackgroundConfig = {
  required: true,
  setsNamespace: true,
  givens: new Map([
    ['custodial', 'I am logged in to a custodial account'],
    ['logged-out', 'I am not logged in'],
  ]),
};

const story = (id: string, gherkin: string) =>
  [`## ${id}: ${id}`, '', '```gherkin', gherkin, '```', ''].join('\n');

const AREA = [
  '# X',
  '',
  story(
    'x-001',
    'Feature: F\n\n  Scenario: Shared\n    When I go\n\n  Scenario: Hosted\n    When I pay',
  ),
  story('x-002', 'Feature: F\n\n  Rule: R\n\n    Scenario: Ruled\n      When I go'),
  story(
    'x-003',
    'Feature: F\n\n  Scenario Outline: Rows <n>\n    When I pay <n>\n\n    Examples:\n      | n |\n      | 1 |\n      | 2 |',
  ),
  // Its own Given puts it out of the custodial account its Rule sets.
  story('x-004', 'Feature: F\n\n  Scenario: Leaves\n    Given I am not logged in\n    When I go'),
  story(
    'x-005',
    'Feature: F\n\n  Scenario: Shared\n    When I go\n\n  Scenario Outline: None <n>\n    When I pay <n>\n\n    Examples:\n      | n |',
  ),
].join('\n');

/** Each scenario's namespaces, by story and scenario order. */
const NAMESPACES_OF: Readonly<Record<string, readonly (readonly string[])[]>> = {
  'x-001': [['custodial', 'logged-out'], ['custodial']],
  'x-002': [['custodial', 'logged-out']],
  'x-003': [['custodial'], ['logged-out']],
  'x-004': [['custodial', 'logged-out']],
  'x-005': [['custodial', 'logged-out']],
};

/** The area's stories as imported, and an invalid variant per scenario and namespace. */
const imported = () => {
  const { stories } = markdownStoriesParser().parse({ name: 'x.md', bytes: toBytes(AREA) });
  const all: StoryScenarios[] = stories.map((one) => {
    const { name, tags, scenarios } = gherkinParser().parse(
      `${one.id}.feature`,
      one.gherkin.join('\n'),
    );
    const slugs = scenarioSlugs(
      one.id,
      scenarios.map((scenario) => scenario.name),
    );
    return {
      entry: { id: one.id, area: 'x' } as ManifestEntry,
      feature: name,
      tags,
      scenarios: scenarios.map((scenario, index) => ({ ...scenario, slug: String(slugs[index]) })),
    };
  });
  const outcomes = all.flatMap((one) =>
    one.scenarios.flatMap((scenario, index) =>
      (NAMESPACES_OF[one.entry.id]?.[index] ?? []).map(
        (namespace) =>
          ({
            storyId: one.entry.id,
            slug: scenario.slug,
            namespace,
            status: { kind: 'invalid', reason: 'no Background' },
          }) as ScenarioOutcome,
      ),
    ),
  );
  return { stories: all, outcomes };
};

describe('draftBackgrounds, a Rule per namespace', () => {
  it('drafts what it can, and rejects Rules already there, outlines split by kind, and a scenario a Rule would not hold', async () => {
    const fs = memoryFileSystem();
    const snapshot = await fixtureSnapshot();
    const { stories, outcomes } = imported();
    const deps = fixtureResolveDeps({
      classify: classify(NAMESPACES, new Map()),
      variant: variantOf(NAMESPACES),
      invalid: (scenario) => backgroundProblem(scenario, BACKGROUND, NAMESPACES),
    });
    const result = await draftBackgrounds(
      {
        source: {
          name: 'o/r',
          availability: async () => ({ ok: true }),
          resolve: async () => FIXTURE_SHA,
          fetch: async () => ({ ...snapshot, areas: [{ name: 'x.md', bytes: toBytes(AREA) }] }),
        },
        parser: markdownStoriesParser(),
        features: gherkinParser(),
        fs,
        resolve: (all) => resolvePlans(deps, all),
      },
      {
        stories,
        outcomes,
        background: BACKGROUND,
        namespaces: NAMESPACES,
        sha: FIXTURE_SHA,
        out: '/d',
      },
    );

    assert.deepEqual(
      result.drafts.map((draft) => [draft.id, draft.kind]),
      [
        ['x-001', 'rules'],
        ['x-002', 'rules'],
        ['x-003', 'rules'],
        ['x-004', 'rules'],
        ['x-005', 'rules'],
      ],
    );
    assert.deepEqual(result.rejected, [
      { id: 'x-002', reason: 'it has Rules already' },
      { id: 'x-003', reason: 'an outline whose rows run in different namespaces' },
      { id: 'x-005', reason: 'a Scenario Outline with no Examples rows' },
      {
        id: 'x-004',
        reason: '"Leaves (custodial)" would run in logged-out, not its Rule\'s namespace',
      },
    ]);
    const drafted = toText(fs.files.get('/d/x.md') ?? new Uint8Array());
    assert.match(
      drafted,
      / {2}Rule: custodial\n\n {4}Background:\n {6}Given I am logged in to a custodial account\n\n {4}Scenario: Shared \(custodial\)\n {6}When I go\n\n {4}Scenario: Hosted \(custodial\)\n {6}When I pay\n\n {2}Rule: logged-out\n\n {4}Background:\n {6}Given I am not logged in\n\n {4}Scenario: Shared \(logged-out\)\n {6}When I go\n```/,
    );
    // The rejected stories are left as they were.
    assert.match(drafted, /## x-004: x-004\n\n```gherkin\nFeature: F\n\n {2}Scenario: Leaves\n/);
    assert.equal(result.after.invalid, 5);
  });
});
