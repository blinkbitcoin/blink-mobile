import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { markdownStoriesParser } from '../../../src/adapters/markdown-stories-parser.mts';
import { draftBackgrounds } from '../../../src/app/draft-backgrounds.mts';
import { resolvePlans } from '../../../src/app/resolve-plans.mts';
import { type BackgroundConfig, backgroundProblem } from '../../../src/domain/background.mts';
import { parseNamespaceConfig } from '../../../src/domain/namespaces.mts';
import type { ScenarioOutcome } from '../../../src/domain/outcome.mts';
import { toText } from '../../../src/domain/text.mts';
import type { StorySource } from '../../../src/ports/story-source.mts';
import { fixtureResolveDeps, resolvedFixtures } from '../../support/contract.mts';
import { FIXTURE_SHA, fixtureSnapshot, memoryFileSystem } from '../../support/fakes.mts';

const NAMESPACES = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'logged-out': 'None.', other: 'Else.' },
  overrides: 'o.json',
  rules: [{ name: 'given', namespaces: ['custodial'], given: /custodial account/ }],
});

/** Every story needs a Background whose Given a rule recognises. */
const BACKGROUND: BackgroundConfig = {
  required: true,
  setsNamespace: true,
  givens: new Map([
    ['custodial', 'I am logged in to a custodial account'],
    // Not what the rule recognises: the check rejects it.
    ['logged-out', 'I have nothing'],
    // Text that breaks the Gherkin: the check rejects it too.
    ['other', 'x\n  Scenario Outline: O\n    Given <a>'],
  ]),
};

/** The fixture stories' outcomes, each story put in the namespace given here, invalid. */
const NAMESPACE_OF: Readonly<Record<string, string>> = {
  'home-001': 'custodial',
  'home-040': 'custodial',
  'send-001': 'logged-out',
  'send-052': 'other',
  'map-001': 'custodial',
};

const withNamespaces = (outcomes: readonly ScenarioOutcome[]): ScenarioOutcome[] =>
  outcomes.map((outcome) => {
    const namespace = NAMESPACE_OF[outcome.storyId];
    return namespace === undefined
      ? outcome
      : { ...outcome, namespace, status: { kind: 'invalid', reason: 'no Background' } };
  });

/** The fixture source, without the map area: its stories are not there to draft into. */
const source = async (): Promise<StorySource> => {
  const snapshot = await fixtureSnapshot();
  return {
    name: snapshot.repo,
    availability: async () => ({ ok: true }),
    resolve: async () => FIXTURE_SHA,
    fetch: async (sha) => ({
      ...snapshot,
      sha,
      areas: snapshot.areas.filter((file) => file.name !== 'map.md'),
    }),
  };
};

describe('draftBackgrounds', () => {
  it('drafts what it can into the area files, checks each, and says what it would unblock', async () => {
    const fs = memoryFileSystem();
    const { stories, outcomes } = await resolvedFixtures(fs);
    const resolveDeps = fixtureResolveDeps({
      invalid: (scenario) => backgroundProblem(scenario, BACKGROUND, NAMESPACES),
    });
    const result = await draftBackgrounds(
      {
        source: await source(),
        parser: markdownStoriesParser(),
        features: gherkinParser(),
        fs,
        resolve: (all) => resolvePlans(resolveDeps, all),
      },
      {
        stories,
        outcomes: withNamespaces(outcomes),
        background: BACKGROUND,
        namespaces: NAMESPACES,
        sha: FIXTURE_SHA,
        out: '/drafts',
      },
    );

    assert.deepEqual(
      result.drafts
        .filter((draft) => draft.kind !== 'valid')
        .map((draft) => [draft.id, draft.kind]),
      [
        ['home-001', 'drafted'],
        ['home-040', 'drafted'],
        ['map-001', 'drafted'],
        ['send-001', 'drafted'],
        ['send-052', 'drafted'],
      ],
    );
    assert.deepEqual(
      result.rejected.map((one) => one.id),
      ['map-001', 'send-001', 'send-052'],
    );
    assert.match(String(result.rejected[0]?.reason), /map-001 is not in the source at a{40}/);
    assert.match(String(result.rejected[1]?.reason), /no Given that sets the kind of account/);
    assert.match(String(result.rejected[2]?.reason), /send-052/);

    assert.deepEqual(result.written, ['home.md']);
    const home = toText(fs.files.get('/drafts/home.md') ?? new Uint8Array());
    assert.equal(
      home.match(/ {2}Background:\n {4}Given I am logged in to a custodial account\n/g)?.length,
      2,
    );

    // Re-resolved under the Background rule: only the two drafted stories pass it.
    const drafted = outcomes.filter((outcome) => outcome.storyId.startsWith('home-')).length;
    assert.equal(result.after.invalid, outcomes.length - drafted);
    assert.equal(
      result.before.invalid,
      outcomes.filter((outcome) => outcome.storyId in NAMESPACE_OF).length,
    );
  });
});
