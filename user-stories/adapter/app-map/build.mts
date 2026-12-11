// The app map from what the source says (navigators, screens, the controls that open a
// screen and where they are) and the overlay. Paths are found breadth first from the start,
// so each screen's is the shortest the controls give; the overlay's paths win.
import type {
  Action,
  AppMapData,
  AppNavigator,
  AppScreen,
  ScreenReach,
  Selector,
} from '../../../tools/story-contract/src/dsl/index.mts';
import type { NavigationSource, ScreenSource } from './navigators.mts';
import type { Overrides, ScreenOverride } from './overrides.mts';
import type { Label, Trigger } from './triggers.mts';

/** A control of a screen that opens another. */
export type Edge = { readonly host: string; readonly route: string; readonly label: Label };

export type MapInput = {
  readonly navigation: NavigationSource;
  readonly edges: readonly Edge[];
  readonly overrides: Overrides;
  readonly string: (key: string) => string;
};

const SELECTOR: Readonly<Record<Label['by'], Selector['kind']>> = {
  text: 'text',
  a11y: 'a11yLabel',
};

/** A text control is scrolled to first (a long list); a labelled icon is tapped. */
export const actionsOf = (label: Label, string: (key: string) => string): Action[] => {
  const target: Selector = { kind: SELECTOR[label.by], value: string(label.key) };
  return label.by === 'text'
    ? [
        { kind: 'scroll', until: target },
        { kind: 'tap', target },
      ]
    : [{ kind: 'tap', target }];
};

/**
 * The screen hosting each module's controls: the one screen it is fewest imports from. Each
 * route's distances list a module once, so an equal distance is always another screen's.
 */
export const hostsOf = (
  distances: ReadonlyMap<string, ReadonlyMap<string, number>>,
): Map<string, string> => {
  const best = new Map<string, { route: string; depth: number; tied: boolean }>();
  for (const [route, files] of distances)
    for (const [file, depth] of files) {
      const current = best.get(file);
      if (current === undefined || depth < current.depth)
        best.set(file, { route, depth, tied: false });
      else if (depth === current.depth) best.set(file, { ...current, tied: true });
    }
  return new Map([...best].flatMap(([file, item]) => (item.tied ? [] : [[file, item.route]])));
};

/** Every screen's controls, from the modules each hosts. */
export const edgesOf = (
  hosts: ReadonlyMap<string, string>,
  triggers: (file: string) => readonly Trigger[],
): Edge[] =>
  [...hosts].flatMap(([file, host]) => triggers(file).map((trigger) => ({ host, ...trigger })));

type Reaches = Map<string, ScreenReach>;

/** The route of the screen that renders a navigator's component, or null. */
const hostOf = (input: MapInput, component: string | null): string | null =>
  component === null
    ? null
    : (input.navigation.screens.find((screen) => screen.component === component)?.route ?? null);

const firstReaches = (input: MapInput, reaches: Reaches): string[] => {
  const tabs = input.navigation.screens.filter((screen) => screen.tabLabel !== null);
  for (const screen of tabs)
    reaches.set(screen.route, {
      from: null,
      actions: [
        {
          kind: 'tap',
          target: { kind: 'a11yLabel', value: input.string(screen.tabLabel as string) },
        },
      ],
    });
  return tabs.map((screen) => screen.route);
};

/** The derived edges out of a screen: its controls, and the first screen of a navigator in it. */
const derivedOut = (input: MapInput, host: string): [string, Action[]][] => [
  ...input.navigation.navigators.flatMap((navigator): [string, Action[]][] =>
    hostOf(input, navigator.component) === host && navigator.initial !== null
      ? [[navigator.initial, []]]
      : [],
  ),
  ...input.edges
    .filter((edge) => edge.host === host)
    .map((edge): [string, Action[]] => [edge.route, actionsOf(edge.label, input.string)]),
];

type Fixed = ReadonlyMap<string, ScreenReach | null>;

/** The edges out of a screen: the overlay's from it, and the derived ones to any other screen. */
const edgesOut = (input: MapInput, fixed: Fixed, host: string): [string, Action[]][] => [
  ...derivedOut(input, host).filter(([route]) => !fixed.has(route)),
  ...[...fixed].flatMap(([route, reach]): [string, Action[]][] =>
    reach?.from === host ? [[route, [...reach.actions]]] : [],
  ),
];

/** The paths found breadth first from the start; the overlay's replace any found. */
export const reachesOf = (input: MapInput): Reaches => {
  const reaches: Reaches = new Map();
  const fixed: Fixed = new Map(
    [...input.overrides.screens].flatMap(([route, item]) =>
      item.reach === undefined ? [] : [[route, item.reach]],
    ),
  );
  const queue = [
    ...firstReaches(input, reaches),
    ...[...fixed].flatMap(([route, reach]) => (reach?.from === null ? [route] : [])),
  ];
  for (let index = 0; index < queue.length; index++) {
    const host = queue[index] as string;
    for (const [route, actions] of edgesOut(input, fixed, host)) {
      if (reaches.has(route) || route === host) continue;
      reaches.set(route, { from: host, actions });
      queue.push(route);
    }
  }
  for (const [route, reach] of fixed)
    if (reach === null) reaches.delete(route);
    else reaches.set(route, reach);
  return reaches;
};

const navigatorsOf = (input: MapInput): AppNavigator[] =>
  input.navigation.navigators.map((navigator) => ({
    name: navigator.name,
    kind: navigator.kind,
    host: hostOf(input, navigator.component),
  }));

/** The screen's path, held to the namespaces the overlay gives it, if any. */
const derivedReach = (reach: ScreenReach | undefined, override: ScreenOverride | undefined) => {
  if (reach === undefined) return null;
  return override?.namespaces === undefined ? reach : { ...reach, namespaces: override.namespaces };
};

/** Its paths: none for the namespaces a launch lands on it in, then the derived one. */
const reachFor = (reach: ScreenReach | undefined, override: ScreenOverride | undefined) => {
  const derived = derivedReach(reach, override);
  if (override?.startsIn === undefined) return derived;
  const start: ScreenReach = { from: null, actions: [], namespaces: override.startsIn };
  return derived === null ? start : [start, derived];
};

const screenOf = (input: MapInput, source: ScreenSource, reaches: Reaches): AppScreen => {
  const override = input.overrides.screens.get(source.route);
  const titles = [...new Set([...source.titles.map(input.string), ...(override?.titles ?? [])])];
  const shown = source.header
    ? source.titles.slice(0, 1).map((key) => ({ kind: 'text', value: input.string(key) }) as const)
    : [];
  const ruled = input.overrides.rules
    .filter((rule) => rule.routes.test(source.route))
    .flatMap((rule) => rule.requires);
  return {
    route: source.route,
    navigator: source.navigator,
    titles,
    reach: reachFor(reaches.get(source.route), override),
    landmarks: override?.landmarks ?? shown,
    requires: [...new Set([...ruled, ...(override?.requires ?? [])])] as AppScreen['requires'],
  };
};

/** The map, navigators and screens in source order. */
export const buildAppMap = (input: MapInput): AppMapData => {
  const reaches = reachesOf(input);
  return {
    navigators: navigatorsOf(input),
    screens: input.navigation.screens.map((source) => screenOf(input, source, reaches)),
  };
};
