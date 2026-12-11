import { fail } from '../domain/errors.mts';
import { type FlowScope, scenarioSlugs } from '../domain/flows.mts';
import { LAYOUT } from '../domain/layout.mts';
import { type ManifestEntry, parseManifest } from '../domain/manifest.mts';
import type { Scenario } from '../domain/story.mts';
import { toText } from '../domain/text.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';
import type { FileSystem } from '../ports/file-system.mts';

export type SluggedScenario = Scenario & { readonly slug: string };

/** An imported story: its index entry, Feature line, tags and scenarios, steps included. */
export type StoryScenarios = {
  readonly entry: ManifestEntry;
  /** The Feature line, `As a …, I want …, so that …`. */
  readonly feature: string;
  readonly tags: readonly string[];
  readonly scenarios: readonly SluggedScenario[];
};

export type ReadDeps = { readonly fs: FileSystem; readonly features: FeatureParser };

const readStory = async (
  deps: ReadDeps,
  directory: string,
  entry: ManifestEntry,
): Promise<StoryScenarios> => {
  const bytes =
    (await deps.fs.read(`${directory}/${entry.file}`)) ??
    fail('not-imported', `${directory}/${entry.file} is missing: run verify, then the import`);
  const { name, tags, scenarios } = deps.features.parse(entry.file, toText(bytes));
  const slugs = scenarioSlugs(
    entry.id,
    scenarios.map((scenario) => scenario.name),
  );
  return {
    entry,
    feature: name,
    tags,
    scenarios: scenarios.map((scenario, index) => ({ ...scenario, slug: slugs[index] as string })),
  };
};

/** Every imported story, in index.json's order, read from the directory the import wrote. */
export const readStories = async (deps: ReadDeps, directory: string): Promise<StoryScenarios[]> => {
  const index =
    (await deps.fs.read(`${directory}/${LAYOUT.index}`)) ??
    fail('not-imported', `${directory} has no ${LAYOUT.index}: run the import first`);
  const entries = parseManifest(toText(index));
  return Promise.all(entries.map((entry) => readStory(deps, directory, entry)));
};

export type StoryFilter = { readonly area: string | null; readonly id: string | null };

export type Selection = { readonly stories: readonly StoryScenarios[]; readonly scope: FlowScope };

const matches = (filter: StoryFilter, { entry }: StoryScenarios): boolean =>
  (filter.area === null || entry.area === filter.area) &&
  (filter.id === null || entry.id === filter.id);

/** The stories an `--area` or `--id` names, and the part of the flows directory they own. */
export const selectStories = (
  stories: readonly StoryScenarios[],
  filter: StoryFilter,
): Selection => {
  const selected = stories.filter((story) => matches(filter, story));
  const first = selected[0] ?? fail('usage', `no story matches ${JSON.stringify(filter)}`);
  const area = filter.id === null ? filter.area : first.entry.area;
  return { stories: selected, scope: { area, storyId: filter.id } };
};
