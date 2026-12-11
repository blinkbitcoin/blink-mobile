import type { ReviewSummary } from './variants.mts';

/*
 * What a refresh brought: the stories and scenarios upstream added, changed and removed
 * since the last import, by area and namespace, the reviewed entries that went stale, and
 * the new or changed scenarios no rule classifies. Compared by snapshot: each story's and
 * each scenario's hash, and the namespaces each scenario was in.
 */

export type ScenarioSnapshot = {
  /** `<story id>--<slug>`. */
  readonly key: string;
  readonly hash: string;
  /** Its namespaces (`unclassified` alone when nothing classified it); empty for none. */
  readonly namespaces: readonly string[];
};

export type StorySnapshot = {
  readonly id: string;
  readonly area: string;
  readonly hash: string;
  readonly scenarios: readonly ScenarioSnapshot[];
};

export const CHANGES = ['added', 'changed', 'removed'] as const;

export type Change = (typeof CHANGES)[number];

export type StoryChange = { readonly id: string; readonly area: string; readonly change: Change };

export type ScenarioChange = ScenarioSnapshot & {
  readonly area: string;
  readonly change: Change;
};

export type Changes = {
  readonly stories: readonly StoryChange[];
  readonly scenarios: readonly ScenarioChange[];
};

type Keyed = { readonly hash: string };

type Changed<Item> = { readonly item: Item; readonly change: Change };

/** What happened to an item of `after`: added, changed, or nothing. */
const changeOf = <Item extends Keyed>(was: Item | undefined, item: Item): Changed<Item>[] => {
  if (was === undefined) return [{ item, change: 'added' }];
  return was.hash === item.hash ? [] : [{ item, change: 'changed' }];
};

/** What happened to each key between the two maps: added, changed or removed. */
const changesOf = <Item extends Keyed>(
  before: ReadonlyMap<string, Item>,
  after: ReadonlyMap<string, Item>,
): Changed<Item>[] => [
  ...[...after].flatMap(([key, item]) => changeOf(before.get(key), item)),
  ...[...before]
    .filter(([key]) => !after.has(key))
    .map(([, item]): Changed<Item> => ({ item, change: 'removed' })),
];

const scenarioMap = (stories: readonly StorySnapshot[]) =>
  new Map(
    stories.flatMap((story) =>
      story.scenarios.map((scenario) => [scenario.key, { ...scenario, area: story.area }]),
    ),
  );

/** The stories and scenarios added, changed and removed from `before` to `after`. */
export const diffSnapshots = (
  before: readonly StorySnapshot[],
  after: readonly StorySnapshot[],
): Changes => ({
  stories: changesOf(
    new Map(before.map((story) => [story.id, story])),
    new Map(after.map((story) => [story.id, story])),
  ).map(({ item, change }) => ({ id: item.id, area: item.area, change })),
  scenarios: changesOf(scenarioMap(before), scenarioMap(after)).map(({ item, change }) => ({
    ...item,
    change,
  })),
});

/** The keys of the scenarios a refresh added or changed: what its proposals are for. */
export const freshKeys = (changes: Changes): Set<string> =>
  new Set(changes.scenarios.filter((item) => item.change !== 'removed').map((item) => item.key));

export type RefreshReport = {
  /** The commit imported before, or null for a first import. */
  readonly from: string | null;
  readonly to: string;
  readonly changes: Changes;
  readonly review: ReviewSummary;
  /** Added or changed scenarios no rule or reviewed entry classifies. */
  readonly unclassified: readonly string[];
};
