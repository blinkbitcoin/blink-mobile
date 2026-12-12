import { LAYOUT } from './layout.mts';
import type { ManifestEntry } from './manifest.mts';
import type { ParsedFeature, Scenario } from './story.mts';
import { storyTags } from './tags.mts';
import { sameStrings } from './text.mts';

/*
 * The offline checks of an imported tree against its own manifest: what `verify` runs where
 * the source cannot be reached. Each answers a list of problems, empty when all is well.
 */

const LINK = /^[a-z][a-z0-9+.-]*:\/\//;

/**
 * The tags an entry's feature file must carry: the import's, derived as the import derives
 * them, then the story's own.
 */
export const entryTags = (entry: ManifestEntry): string[] => [
  ...storyTags(entry, { shots: entry.shots, noShot: entry.noShot }),
  ...entry.tags,
];

const scenarioKeys = (scenarios: readonly Pick<Scenario, 'name' | 'hash'>[]): string[] =>
  scenarios.map(({ name, hash }) => `${name} ${hash}`);

export const featureProblems = (entry: ManifestEntry, feature: ParsedFeature): string[] => {
  const tags = entryTags(entry);
  return [
    ...(sameStrings(feature.tags, tags)
      ? []
      : [`${entry.file}: tags ${feature.tags.join(' ')}, index.json says ${tags.join(' ')}`]),
    ...(sameStrings(scenarioKeys(feature.scenarios), scenarioKeys(entry.scenarios))
      ? []
      : [`${entry.file}: scenarios differ from index.json`]),
  ];
};

const duplicates = (values: readonly string[]): string[] => [
  ...new Set(values.filter((value, index) => values.indexOf(value) !== index)),
];

/** Files the manifest needs that are missing, features it does not list, ids it lists twice. */
export const treeProblems = (
  entries: readonly ManifestEntry[],
  present: ReadonlySet<string>,
): string[] => {
  const features = new Set(entries.map((entry) => entry.file));
  const shots = entries.flatMap((entry) => entry.shots.filter((shot) => !LINK.test(shot)));
  const required = [LAYOUT.source, LAYOUT.glossary, ...features, ...shots];
  return [
    ...required.filter((path) => !present.has(path)).map((path) => `missing: ${path}`),
    ...[...present]
      .filter((path) => path.endsWith('.feature') && !features.has(path))
      .map((path) => `not in index.json: ${path}`),
    ...duplicates(entries.map((entry) => entry.id)).map(
      (id) => `listed twice in index.json: ${id}`,
    ),
  ];
};
