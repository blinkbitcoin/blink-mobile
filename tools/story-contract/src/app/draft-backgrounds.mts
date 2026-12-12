import { type BackgroundConfig, backgroundProblem } from '../domain/background.mts';
import {
  type Draft,
  type DraftResult,
  draftFor,
  type Patch,
  patchArea,
  type Rejected,
  withBackground,
} from '../domain/background-draft.mts';
import type { NamespaceConfig } from '../domain/namespaces.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import type { StatusKind } from '../domain/status.mts';
import { type Story, scenarioHash } from '../domain/story.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { StoryParser } from '../ports/story-parser.mts';
import type { StorySource } from '../ports/story-source.mts';
import type { StoryScenarios } from './read-stories.mts';

/*
 * Drafted Backgrounds, for upstream (`story-contract backgrounds`). Each story without a
 * valid Background whose scenarios all run in one namespace gets one, drafted into its area
 * file as upstream has it at the imported commit. Every draft is checked: the story's
 * Gherkin with it parses, and every scenario of it passes the consumer's Background rules;
 * one that does not is rejected, saying why. Then the stories are resolved again as they
 * would be imported with the drafts in, so the report says what the drafts would unblock,
 * and what they would hold for review (a reviewed entry is pinned to a scenario's text).
 */

export type DraftDeps = {
  readonly source: StorySource;
  readonly parser: StoryParser;
  readonly features: FeatureParser;
  readonly fs: FileSystem;
  /** Resolves stories as compile does: the classifier and resolver chain of the contract. */
  readonly resolve: (stories: readonly StoryScenarios[]) => Promise<ScenarioOutcome[]>;
};

export type DraftRequest = {
  readonly stories: readonly StoryScenarios[];
  readonly outcomes: readonly ScenarioOutcome[];
  readonly background: BackgroundConfig;
  readonly namespaces: NamespaceConfig | null;
  /** The commit the stories were imported from: what the area files are drafted against. */
  readonly sha: string;
  /** Where the drafted area files go, under their names in the source. */
  readonly out: string;
};

const draftsOf = (request: DraftRequest): Draft[] =>
  request.stories.map((story) =>
    draftFor(
      {
        id: story.entry.id,
        scenarios: story.scenarios.map((scenario) => {
          const variants = request.outcomes.filter(
            (outcome) => outcome.storyId === story.entry.id && outcome.slug === scenario.slug,
          );
          return {
            namespaces: variants.flatMap((outcome) => outcome.namespace ?? []),
            invalid: variants.some((outcome) => outcome.status.kind === 'invalid'),
          };
        }),
      },
      request.background.givens,
    ),
  );

/** Why the story's Gherkin with the draft fails, or null when it parses and passes. */
const draftProblem = (
  deps: DraftDeps,
  request: DraftRequest,
  { story, given }: { readonly story: Story; readonly given: string },
) => {
  try {
    const { scenarios } = deps.features.parse(
      `${story.id}.feature`,
      withBackground(story.gherkin, given).join('\n'),
    );
    const problems = scenarios.flatMap(
      (scenario) => backgroundProblem(scenario, request.background, request.namespaces) ?? [],
    );
    return problems[0] ?? null;
  } catch (error) {
    return (error as Error).message;
  }
};

/** The source's stories by id, each with the area file it is in. */
const upstreamStories = async (deps: DraftDeps, sha: string) => {
  const snapshot = await deps.source.fetch(sha);
  const areas = new Map(snapshot.areas.map((file) => [file.name, toText(file.bytes)]));
  const stories = new Map(
    snapshot.areas.flatMap((file) =>
      deps.parser.parse(file).stories.map((story) => [story.id, story]),
    ),
  );
  return { areas, stories };
};

/** The scenarios as an import of the drafted story would read them. */
const drafted = (story: StoryScenarios, given: string): StoryScenarios => ({
  ...story,
  scenarios: story.scenarios.map((scenario) => {
    const steps = [{ keyword: 'Given', text: given }, ...scenario.steps];
    return {
      ...scenario,
      steps,
      background: (scenario.background ?? 0) + 1,
      hash: scenarioHash(scenario.name, steps),
    };
  }),
});

const countByStatus = (outcomes: readonly ScenarioOutcome[]) => {
  const counts: Partial<Record<StatusKind, number>> = {};
  for (const { status } of outcomes) counts[status.kind] = (counts[status.kind] ?? 0) + 1;
  return counts;
};

type Checked = { readonly patches: Map<string, Patch[]>; readonly rejected: Rejected[] };

/** Each draft checked against its upstream story; the good ones as patches by area file. */
const checkDrafts = (
  deps: DraftDeps,
  request: DraftRequest,
  { drafts, upstream }: { drafts: readonly Draft[]; upstream: ReadonlyMap<string, Story> },
): Checked => {
  const patches = new Map<string, Patch[]>();
  const rejected: Rejected[] = [];
  for (const { id, given } of drafts) {
    const story = upstream.get(id);
    const problem =
      story === undefined
        ? `${id} is not in the source at ${request.sha}`
        : draftProblem(deps, request, { story, given: String(given) });
    if (problem !== null || story === undefined) rejected.push({ id, reason: String(problem) });
    else
      patches.set(story.origin.file, [
        ...(patches.get(story.origin.file) ?? []),
        { line: story.origin.line, given: String(given) },
      ]);
  }
  return { patches, rejected };
};

export const draftBackgrounds = async (
  deps: DraftDeps,
  request: DraftRequest,
): Promise<DraftResult> => {
  const drafts = draftsOf(request);
  const toDraft = drafts.filter((draft) => draft.kind === 'drafted');
  const upstream = await upstreamStories(deps, request.sha);
  const { patches, rejected } = checkDrafts(deps, request, {
    drafts: toDraft,
    upstream: upstream.stories,
  });
  for (const [file, list] of patches)
    await deps.fs.write(
      `${request.out}/${file}`,
      toBytes(patchArea(String(upstream.areas.get(file)), list)),
    );
  const accepted = new Map(
    toDraft
      .filter((draft) => !rejected.some((one) => one.id === draft.id))
      .map((draft) => [draft.id, String(draft.given)]),
  );
  const after = await deps.resolve(
    request.stories.map((story) => {
      const given = accepted.get(story.entry.id);
      return given === undefined ? story : drafted(story, given);
    }),
  );
  return {
    drafts,
    rejected,
    written: [...patches.keys()].toSorted(),
    before: countByStatus(request.outcomes),
    after: countByStatus(after),
  };
};
