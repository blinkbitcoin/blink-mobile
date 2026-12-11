import type { AppMapData, AppScreen } from './app-map.mts';
import type { Action, Selector } from './ir.mts';
import type { RequirementKind } from './requirements.mts';

/*
 * Reaching a screen by the name a story calls it: its route or one of its titles, case and a
 * leading "the" or a trailing "screen" aside. The path is the screen's reach after its
 * `from` screen's, back to the start, and ends by checking the screen's first landmark.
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

/** The path from the start, or null when a screen on it has no reach. The map has no cycles. */
const pathOf = (routes: ReadonlyMap<string, AppScreen>, screen: AppScreen): Path | null => {
  if (screen.reach === null) return null;
  const { from, actions } = screen.reach;
  const before =
    from === null ? { actions: [], requires: [] } : pathOf(routes, routes.get(from) as AppScreen);
  if (before === null) return null;
  return {
    actions: [...before.actions, ...actions],
    requires: [...new Set([...before.requires, ...screen.requires])],
  };
};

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

/** How to reach the screen a story names, or why the map cannot tell. */
export const navigation = (map: AppMapData, name: string): Navigation => {
  const routes = new Map(map.screens.map((screen) => [screen.route, screen]));
  const found = candidates(map, screenKey(name));
  const reachable = found.flatMap((screen) => {
    const path = pathOf(routes, screen);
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
  return none(found.length > 0 ? NO_PATH : NOT_IN_MAP, name);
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

const reachText = (screen: AppScreen): string => {
  if (screen.reach === null) return 'no path (navigateTo declines it)';
  const start = screen.reach.from === null ? 'start' : screen.reach.from;
  return [start, ...screen.reach.actions.map(actionText)].join(' › ');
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
