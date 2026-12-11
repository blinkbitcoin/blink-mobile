import { fail, type StoryContractError } from './errors.mts';
import { type Action, isSelector, type Selector } from './ir.mts';
import { parseActions } from './override.mts';
import { type RequirementKind, requirementKind } from './requirements.mts';

/*
 * The app's screens, platform-neutral: the navigator each belongs to, the names a story may
 * call it by, how to reach it from the start (where a launch lands), what is on screen once
 * it is up, and what reaching it needs. A consumer generates it from its app's source; a
 * step reaches a screen through it (`navigateTo` in a builder's context), and the proposer is
 * shown it.
 *
 *   { "navigators": [{ "name": "Tabs", "kind": "tabs", "host": null }],
 *     "screens": [{ "route": "Home", "navigator": "Tabs", "titles": ["Home"],
 *                   "reach": { "from": null, "actions": [{ "kind": "tap", … }] },
 *                   "landmarks": [{ "kind": "text", "value": "Send" }], "requires": [] }] }
 */

export type AppNavigator = {
  readonly name: string;
  /** `stack`, `tabs`, or the consumer's own word for it. */
  readonly kind: string;
  /** The route it is a screen of, or null for the root. */
  readonly host: string | null;
};

export type ScreenReach = {
  /** The screen the actions start on; null: the start, where a launch lands. */
  readonly from: string | null;
  readonly actions: readonly Action[];
};

export type AppScreen = {
  readonly route: string;
  readonly navigator: string;
  /** Its title first, then any other name a story may use; may be empty. */
  readonly titles: readonly string[];
  /** How to reach it, or null when no path to it is known. */
  readonly reach: ScreenReach | null;
  /** What is on screen once it is up; the first is checked on arrival. */
  readonly landmarks: readonly Selector[];
  /** What a scenario reaching it needs (`backend:card`), its path's included. */
  readonly requires: readonly RequirementKind[];
};

export type AppMapData = {
  readonly navigators: readonly AppNavigator[];
  readonly screens: readonly AppScreen[];
};

export const EMPTY_APP_MAP: AppMapData = { navigators: [], screens: [] };

type Fields = Readonly<Record<string, unknown>>;

const invalid = (why: string): never => fail('config', `app map: ${why}`);

const record = (value: unknown, where: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : invalid(`${where} must be a mapping`);

const list = (value: unknown, where: string): readonly unknown[] =>
  Array.isArray(value) ? value : invalid(`${where} must be a list`);

const name = (value: unknown, where: string): string =>
  typeof value === 'string' && value !== '' ? value : invalid(`${where} must be a name`);

const nameOrNull = (value: unknown, where: string): string | null =>
  value === null ? null : name(value, where);

const toNavigator = (value: unknown, index: number): AppNavigator => {
  const where = `navigators[${index}]`;
  const fields = record(value, where);
  return {
    name: name(fields.name, `${where}.name`),
    kind: name(fields.kind, `${where}.kind`),
    host: nameOrNull(fields.host, `${where}.host`),
  };
};

/** The actions as an override spells them, failing as the rest of the map does. */
const actionsOf = (value: unknown, where: string): Action[] => {
  const items = list(value, `${where}.actions`);
  try {
    return parseActions(`app map: ${where}`, items);
  } catch (error) {
    return fail('config', (error as StoryContractError).message);
  }
};

const toReach = (value: unknown, where: string): ScreenReach | null => {
  if (value === null) return null;
  const fields = record(value, where);
  return {
    from: nameOrNull(fields.from, `${where}.from`),
    actions: actionsOf(fields.actions, where),
  };
};

const toSelector = (value: unknown, where: string): Selector =>
  isSelector(value) ? value : invalid(`${where} must be a selector ({ kind, value })`);

const toScreen = (value: unknown, index: number): AppScreen => {
  const where = `screens[${index}]`;
  const fields = record(value, where);
  return {
    route: name(fields.route, `${where}.route`),
    navigator: name(fields.navigator, `${where}.navigator`),
    titles: list(fields.titles, `${where}.titles`).map((title, at) =>
      name(title, `${where}.titles[${at}]`),
    ),
    reach: toReach(fields.reach, `${where}.reach`),
    landmarks: list(fields.landmarks, `${where}.landmarks`).map((item, at) =>
      toSelector(item, `${where}.landmarks[${at}]`),
    ),
    requires: list(fields.requires, `${where}.requires`).map((kind) =>
      requirementKind(kind, `app map: ${where}.requires`),
    ),
  };
};

const unique = (names: readonly string[], what: string): void => {
  const twice = names.find((item, index) => names.indexOf(item) !== index);
  if (twice !== undefined) invalid(`${what} "${twice}" is listed twice`);
};

/** Whether following `from` from the screen comes back to one already passed (links resolve). */
const loops = (screens: ReadonlyMap<string, AppScreen>, start: string): boolean => {
  const seen = new Set<string>();
  let at: string | null = start;
  while (at !== null) {
    if (seen.has(at)) return true;
    seen.add(at);
    at = (screens.get(at) as AppScreen).reach?.from ?? null;
  }
  return false;
};

/** A screen whose path leads back on itself, or null when every path ends at the start. */
const cycleOf = (screens: ReadonlyMap<string, AppScreen>): string | null =>
  [...screens.keys()].find((start) => loops(screens, start)) ?? null;

const checkLinks = (data: AppMapData): void => {
  const routes = new Map(data.screens.map((screen) => [screen.route, screen]));
  const navigators = new Set(data.navigators.map((navigator) => navigator.name));
  const known = (route: string | null, what: string) => {
    if (route !== null && !routes.has(route)) invalid(`${what} names no screen: "${route}"`);
  };
  for (const navigator of data.navigators) known(navigator.host, `navigator ${navigator.name}`);
  for (const screen of data.screens) {
    if (!navigators.has(screen.navigator))
      invalid(`screen ${screen.route} names no navigator: "${screen.navigator}"`);
    known(screen.reach?.from ?? null, `screen ${screen.route}'s reach`);
  }
  const cycle = cycleOf(routes);
  if (cycle !== null) invalid(`the path to ${cycle} leads back to itself`);
};

/** A consumer's app map, checked: every name it links resolves, and every path ends. */
export const parseAppMap = (raw: unknown): AppMapData => {
  const fields = record(raw, 'the map');
  const data = {
    navigators: list(fields.navigators, 'navigators').map(toNavigator),
    screens: list(fields.screens, 'screens').map(toScreen),
  };
  unique(
    data.navigators.map((navigator) => navigator.name),
    'navigator',
  );
  unique(
    data.screens.map((screen) => screen.route),
    'route',
  );
  checkLinks(data);
  return data;
};
