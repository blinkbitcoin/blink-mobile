import { type AppMapData, type AppScreen, pathsOf, type ScreenReach } from './app-map.mts';
import type { Action, Selector } from './ir.mts';
import type { RequirementKind } from './requirements.mts';

/*
 * Reaching a screen by the name a story calls it: its route or one of its titles, case and a
 * leading "the" or a trailing "screen" aside. The path is the screen's reach after its
 * `from` screen's, back to the start, and ends by checking the screen's first landmark. A
 * scenario takes, at each screen, the first path that holds for its namespace: one with no
 * namespaces, or one that lists it.
 */

export type Navigation =
  | {
      readonly kind: 'route';
      readonly screen: AppScreen;
      readonly actions: readonly Action[];
      readonly requires: readonly RequirementKind[];
    }
  | { readonly kind: 'none'; readonly reason: string };

/** The reasons a navigation step is declined, which the reports group screens by. */
export const NOT_IN_MAP = 'screen not in the app map';
export const NO_PATH = 'no path to the screen in the app map';
export const AMBIGUOUS = 'screen name is ambiguous in the app map';

/** Declined because the screen's paths hold only for other namespaces than the scenario's. */
export const noPathFor = (namespace: string | null): string =>
  namespace === null
    ? 'no path to the screen without a namespace in the app map'
    : `no path to the screen for the ${namespace} namespace in the app map`;

/** A screen name as stories and maps are compared: lower case, no "the …" or "… screen". */
export const screenKey = (value: string): string =>
  value
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '')
    .replace(/ (?:screen|tab|page)$/, '');

type Path = { readonly actions: readonly Action[]; readonly requires: readonly RequirementKind[] };

/** Which namespace's paths to take: the scenario's, or (null) any at all. */
type Route = {
  readonly routes: ReadonlyMap<string, AppScreen>;
  /** The paths a scenario may take; `holds` ignores conditions when asked whether any exists. */
  readonly holds: (path: ScreenReach) => boolean;
};

const START: Path = { actions: [], requires: [] };

/** The path from the start, or null when no path on the way holds. The map has no cycles. */
const pathOf = (route: Route, screen: AppScreen): Path | null => {
  for (const reach of pathsOf(screen).filter(route.holds)) {
    const before =
      reach.from === null ? START : pathOf(route, route.routes.get(reach.from) as AppScreen);
    if (before !== null)
      return {
        actions: [...before.actions, ...reach.actions],
        requires: [...new Set([...before.requires, ...screen.requires])],
      };
  }
  return null;
};

const holdsFor =
  (namespace: string | null) =>
  (path: ScreenReach): boolean =>
    path.namespaces === undefined || (namespace !== null && path.namespaces.includes(namespace));

const candidates = (map: AppMapData, key: string): readonly AppScreen[] => {
  const byRoute = map.screens.filter((screen) => screenKey(screen.route) === key);
  return byRoute.length > 0
    ? byRoute
    : map.screens.filter((screen) => screen.titles.some((title) => screenKey(title) === key));
};

const arrival = (screen: AppScreen): Action[] => {
  const [landmark] = screen.landmarks;
  return landmark === undefined ? [] : [{ kind: 'expectVisible', target: landmark }];
};

const none = (reason: string, name: string): Navigation => ({
  kind: 'none',
  reason: `${reason}: "${name}"`,
});

/** Why no path reaches the screens found: none at all, or none for the namespace. */
const noPath = (found: readonly AppScreen[], any: Route, namespace: string | null): string => {
  if (found.length === 0) return NOT_IN_MAP;
  return found.some((screen) => pathOf(any, screen) !== null) ? noPathFor(namespace) : NO_PATH;
};

/** How a scenario in the namespace (null: none) reaches the screen a story names, or why not. */
export const navigation = (map: AppMapData, name: string, namespace: string | null): Navigation => {
  const routes = new Map(map.screens.map((screen) => [screen.route, screen]));
  const found = candidates(map, screenKey(name));
  const route: Route = { routes, holds: holdsFor(namespace) };
  const reachable = found.flatMap((screen) => {
    const path = pathOf(route, screen);
    return path === null ? [] : [{ screen, path }];
  });
  const [only, other] = reachable;
  if (other !== undefined)
    return none(`${AMBIGUOUS} (${reachable.map((item) => item.screen.route).join(', ')})`, name);
  if (only !== undefined)
    return {
      kind: 'route',
      screen: only.screen,
      actions: [...only.path.actions, ...arrival(only.screen)],
      requires: only.path.requires,
    };
  return none(noPath(found, { routes, holds: () => true }, namespace), name);
};

const quoted = (selector: Selector): string =>
  `${selector.kind === 'text' ? '' : `${selector.kind} `}"${selector.value}"`;

const ACTION_TEXT: Readonly<Record<string, (action: Action) => string>> = {
  tap: (action) => `tap ${quoted((action as Extract<Action, { kind: 'tap' }>).target)}`,
  scroll: (action) => {
    const { until } = action as Extract<Action, { kind: 'scroll' }>;
    return until === null ? 'scroll' : `scroll to ${quoted(until)}`;
  },
};

const actionText = (action: Action): string =>
  ACTION_TEXT[action.kind]?.(action) ?? JSON.stringify(action);

const pathText = (path: ScreenReach): string => {
  const start = path.from === null ? 'start' : path.from;
  const only = path.namespaces === undefined ? '' : ` (${path.namespaces.join(', ')} only)`;
  return `${[start, ...path.actions.map(actionText)].join(' › ')}${only}`;
};

const reachText = (screen: AppScreen): string => {
  const paths = pathsOf(screen);
  return paths.length === 0 ? 'no path (navigateTo declines it)' : paths.map(pathText).join(' | ');
};

const screenLine = (screen: AppScreen): string =>
  [
    `- ${screen.route} [${screen.navigator}]`,
    screen.titles.length === 0 ? '' : ` ${screen.titles.map((title) => `"${title}"`).join(' / ')}`,
    `: ${reachText(screen)}`,
    screen.landmarks.length === 0 ? '' : `; shows ${screen.landmarks.map(quoted).join(', ')}`,
    screen.requires.length === 0 ? '' : `; needs ${screen.requires.join(', ')}`,
  ].join('');

/** The map as the proposer is shown it: one line per navigator, then one per screen. */
export const renderAppMap = (map: AppMapData): string =>
  [
    ...map.navigators.map(
      (navigator) =>
        `- navigator ${navigator.name} (${navigator.kind})${navigator.host === null ? '' : ` in ${navigator.host}`}`,
    ),
    ...map.screens.map(screenLine),
  ].join('\n');
