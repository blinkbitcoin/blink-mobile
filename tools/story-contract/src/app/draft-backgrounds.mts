import { type BackgroundConfig, backgroundProblem } from '../domain/background.mts';
import {
  type Draft,
  type DraftResult,
  draftFor,
  type Patch,
  patchArea,
  type Rejected,
  scenarioBlocks,
  withBackground,
  withRules,
} from '../domain/background-draft.mts';
import { scenarioSlugs } from '../domain/flows.mts';
import type { NamespaceConfig } from '../domain/namespaces.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import type { StatusKind } from '../domain/status.mts';
import type { Story } from '../domain/story.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { StoryParser } from '../ports/story-parser.mts';
import type { StorySource } from '../ports/story-source.mts';
import type { StoryScenarios } from './read-stories.mts';

/*
 * Drafted Backgrounds, for upstream (`story-contract backgrounds`). Each story without a
 * valid Background gets one drafted into its area file as upstream has it at the imported
 * commit: one Background for a story in one namespace, a Rule per namespace for a story in
 * several. Every draft is checked three ways: the story's Gherkin with it parses; every
 * scenario of it passes the consumer's Background rules; and, resolved as an import would
 * read it, every scenario of a Rule is in that Rule's namespace (a scenario's own Given could
 * put it in another). A draft that fails is rejected, saying why, and left out. The report
 * then says what the drafts would unblock, and hold for review.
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

/** Each scenario's namespaces, and whether it is invalid, in the story's order. */
const scenariosOf = (story: StoryScenarios, outcomes: readonly ScenarioOutcome[]) =>
  story.scenarios.map((scenario) => {
    const variants = outcomes.filter(
      (outcome) => outcome.storyId === story.entry.id && outcome.slug === scenario.slug,
    );
    return {
      namespaces: variants.flatMap((outcome) => outcome.namespace ?? []),
      invalid: variants.some((outcome) => outcome.status.kind === 'invalid'),
    };
  });

/** A drafted story: its Gherkin as drafted, and what each scenario of it is meant to run in. */
type Drafted = {
  readonly draft: Draft;
  readonly story: Story;
  readonly gherkin: readonly string[];
  /** By scenario name, the namespace its Rule sets; empty for a single Background. */
  readonly meant: ReadonlyMap<string, string>;
};

const parse = (deps: DraftDeps, id: string, lines: readonly string[]) =>
  deps.features.parse(`${id}.feature`, lines.join('\n')).scenarios;

type Block = { readonly namespaces: readonly string[]; readonly count: number };

/** Each scenario block's namespaces (those of the scenarios it expands to, which must agree). */
const blocksOf = (
  deps: DraftDeps,
  blocks: readonly string[][],
  each: readonly (readonly string[])[],
): Block[] => {
  let next = 0;
  return blocks.map((lines) => {
    const count = parse(deps, 'block', ['Feature: block', ...lines]).length;
    const expanded = each.slice(next, next + count);
    next += count;
    const [first, ...rest] = expanded;
    // A Rule holds a scenario that runs somewhere: one that expands to none would be lost.
    if (first === undefined) throw new Error('a Scenario Outline with no Examples rows');
    if (rest.some((names) => names.join() !== first.join()))
      throw new Error('an outline whose rows run in different namespaces');
    return { namespaces: first, count };
  });
};

/** The namespace each scenario of the drafted Gherkin is under, in its order: its Rule's. */
const ruleOrder = (draft: Draft, blocks: readonly Block[]): string[] =>
  draft.rules.flatMap(({ namespace }) =>
    blocks.flatMap((block) =>
      block.namespaces.includes(namespace)
        ? Array.from({ length: block.count }, () => namespace)
        : [],
    ),
  );

/** The story's Gherkin as drafted, or why it cannot be. */
const draftGherkin = (
  deps: DraftDeps,
  draft: Draft,
  { story, each }: { readonly story: Story; readonly each: readonly (readonly string[])[] },
) => {
  if (draft.kind === 'drafted')
    return { gherkin: withBackground(story.gherkin, String(draft.given)), meant: new Map() };
  const blocks = scenarioBlocks(story.gherkin);
  if (blocks === null) throw new Error('it has Rules already');
  const parts = blocksOf(deps, blocks.scenarios, each);
  const gherkin = withRules(
    blocks,
    parts.map((part) => part.namespaces),
    draft.rules,
  );
  const order = ruleOrder(draft, parts);
  const meant = new Map(
    parse(deps, story.id, gherkin).map(({ name }, index) => [name, String(order[index])]),
  );
  return { gherkin, meant };
};

/** Why the drafted Gherkin fails the Background rules, or null when it passes. */
const ruleProblem = (deps: DraftDeps, request: DraftRequest, drafted: Drafted) =>
  parse(deps, drafted.story.id, drafted.gherkin)
    .map((scenario) => backgroundProblem(scenario, request.background, request.namespaces))
    .find((problem) => problem !== null) ?? null;

/** The source's stories by id, each with the area file it is in, and the files' text. */
const upstreamStories = async (deps: DraftDeps, sha: string) => {
  const snapshot = await deps.source.fetch(sha);
  return {
    areas: new Map(snapshot.areas.map((file) => [file.name, toText(file.bytes)])),
    stories: new Map(
      snapshot.areas.flatMap((file) =>
        deps.parser.parse(file).stories.map((story) => [story.id, story] as const),
      ),
    ),
  };
};

/** One draft made and checked against its upstream story; throws why it cannot be. */
const makeDraft = (
  deps: DraftDeps,
  request: DraftRequest,
  { draft, upstream }: { readonly draft: Draft; readonly upstream: ReadonlyMap<string, Story> },
): Drafted => {
  const story = upstream.get(draft.id);
  if (story === undefined) throw new Error(`${draft.id} is not in the source at ${request.sha}`);
  const imported = request.stories.find((one) => one.entry.id === draft.id) as StoryScenarios;
  const each = scenariosOf(imported, request.outcomes).map((scenario) => scenario.namespaces);
  const made = { draft, story, ...draftGherkin(deps, draft, { story, each }) };
  const problem = ruleProblem(deps, request, made);
  if (problem !== null) throw new Error(problem);
  return made;
};

type Checked = { readonly drafted: Drafted[]; readonly rejected: Rejected[] };

const checkDrafts = (
  deps: DraftDeps,
  request: DraftRequest,
  {
    drafts,
    upstream,
  }: { readonly drafts: readonly Draft[]; readonly upstream: ReadonlyMap<string, Story> },
): Checked => {
  const checked: Checked = { drafted: [], rejected: [] };
  for (const draft of drafts)
    try {
      checked.drafted.push(makeDraft(deps, request, { draft, upstream }));
    } catch (error) {
      checked.rejected.push({ id: draft.id, reason: (error as Error).message });
    }
  return checked;
};

/** The story as an import of its drafted Gherkin would read it. */
const asImported = (deps: DraftDeps, story: StoryScenarios, drafted: Drafted): StoryScenarios => {
  const scenarios = parse(deps, story.entry.id, drafted.gherkin);
  const slugs = scenarioSlugs(
    story.entry.id,
    scenarios.map((scenario) => scenario.name),
  );
  return {
    ...story,
    scenarios: scenarios.map((scenario, index) => ({ ...scenario, slug: String(slugs[index]) })),
  };
};

const resolveWith = (deps: DraftDeps, request: DraftRequest, drafted: readonly Drafted[]) => {
  const byId = new Map(drafted.map((one) => [one.draft.id, one]));
  return deps.resolve(
    request.stories.map((story) => {
      const one = byId.get(story.entry.id);
      return one === undefined ? story : asImported(deps, story, one);
    }),
  );
};

/** The drafts a scenario of which an import would put in another namespace than its Rule's. */
const misplaced = (drafted: readonly Drafted[], outcomes: readonly ScenarioOutcome[]): Rejected[] =>
  drafted.flatMap(({ draft, meant }) => {
    const wrong = outcomes.find(
      (outcome) =>
        outcome.storyId === draft.id &&
        meant.has(outcome.scenario) &&
        outcome.namespace !== meant.get(outcome.scenario),
    );
    return wrong === undefined
      ? []
      : [
          {
            id: draft.id,
            reason: `"${wrong.scenario}" would run in ${wrong.namespace}, not its Rule's namespace`,
          },
        ];
  });

const countByStatus = (outcomes: readonly ScenarioOutcome[]) => {
  const counts: Partial<Record<StatusKind, number>> = {};
  for (const { status } of outcomes) counts[status.kind] = (counts[status.kind] ?? 0) + 1;
  return counts;
};

const writeAreas = async (
  deps: DraftDeps,
  request: DraftRequest,
  {
    drafted,
    areas,
  }: { readonly drafted: readonly Drafted[]; readonly areas: ReadonlyMap<string, string> },
) => {
  const patches = new Map<string, Patch[]>();
  for (const { story, gherkin } of drafted)
    patches.set(story.origin.file, [
      ...(patches.get(story.origin.file) ?? []),
      { line: story.origin.line, gherkin },
    ]);
  for (const [file, list] of patches)
    await deps.fs.write(
      `${request.out}/${file}`,
      toBytes(patchArea(String(areas.get(file)), list)),
    );
  return [...patches.keys()].toSorted();
};

export const draftBackgrounds = async (
  deps: DraftDeps,
  request: DraftRequest,
): Promise<DraftResult> => {
  const drafts = request.stories.map((story) =>
    draftFor(
      { id: story.entry.id, scenarios: scenariosOf(story, request.outcomes) },
      request.background.givens,
    ),
  );
  const upstream = await upstreamStories(deps, request.sha);
  const toDraft = drafts.filter((draft) => draft.kind === 'drafted' || draft.kind === 'rules');
  const checked = checkDrafts(deps, request, { drafts: toDraft, upstream: upstream.stories });
  const first = await resolveWith(deps, request, checked.drafted);
  const wrong = misplaced(checked.drafted, first);
  const kept = checked.drafted.filter((one) => !wrong.some((bad) => bad.id === one.draft.id));
  const after = wrong.length === 0 ? first : await resolveWith(deps, request, kept);
  return {
    drafts,
    rejected: [...checked.rejected, ...wrong],
    written: await writeAreas(deps, request, { drafted: kept, areas: upstream.areas }),
    before: countByStatus(request.outcomes),
    after: countByStatus(after),
  };
};
