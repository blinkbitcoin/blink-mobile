import {
  type Classification,
  classify,
  type NamespaceOverlay,
  NO_NAMESPACE,
  overlayOrphans,
  parseNamespaceOverlay,
  type ScenarioFacts,
} from '../domain/classify.mts';
import { fail } from '../domain/errors.mts';
import { flowName } from '../domain/flows.mts';
import type { NamespaceConfig } from '../domain/namespaces.mts';
import type { Orphan } from '../domain/review.mts';
import { toText } from '../domain/text.mts';
import type { AppMap } from '../ports/app-map.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { StoryScenarios } from './read-stories.mts';

/*
 * A consumer's namespaces, ready to classify: the reviewed overlay read, its entries for a
 * scenario that is gone listed for review, and the app map's path conditions checked against
 * the namespaces the config declares.
 */

const parseJson = (file: string, text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch (error) {
    return fail('config', `${file}: ${(error as Error).message}`);
  }
};

/** The overlay file, or an empty overlay when there is none yet. */
export const readOverlay = async (
  fs: FileSystem,
  config: NamespaceConfig,
): Promise<NamespaceOverlay> => {
  const bytes = await fs.read(config.overrides);
  const raw = bytes === null ? null : parseJson(config.overrides, toText(bytes));
  return parseNamespaceOverlay(config, config.overrides, raw);
};

export const scenarioKeys = (stories: readonly StoryScenarios[]): Set<string> =>
  new Set(
    stories.flatMap(({ entry, scenarios }) =>
      scenarios.map((scenario) => flowName(entry.id, scenario.slug)),
    ),
  );

/** Fails on a map path that holds for a namespace the config does not declare (a typo). */
const assertMapNamespaces = (appMap: AppMap, config: NamespaceConfig): void => {
  const unknown = appMap.namespaces().filter((name) => !config.values.has(name));
  if (unknown.length > 0)
    fail('config', `the app map names namespaces the config does not: ${unknown.join(', ')}`);
};

export type NamespaceSetup = {
  readonly fs: FileSystem;
  readonly config: NamespaceConfig | null;
  readonly appMap: AppMap;
};

export type NamespaceClassifier = {
  /** How resolvePlans classifies each scenario; always none for a consumer without namespaces. */
  readonly classify: (facts: ScenarioFacts) => Classification;
  /** Overlay entries for no scenario, listed for review rather than failing. */
  readonly orphans: readonly Orphan[];
};

export const namespaceClassifier = async (
  { fs, config, appMap }: NamespaceSetup,
  stories: readonly StoryScenarios[],
): Promise<NamespaceClassifier> => {
  if (config === null) return { classify: () => NO_NAMESPACE, orphans: [] };
  assertMapNamespaces(appMap, config);
  const overlay = await readOverlay(fs, config);
  return {
    classify: classify(config, overlay),
    orphans: overlayOrphans(overlay, scenarioKeys(stories)),
  };
};
