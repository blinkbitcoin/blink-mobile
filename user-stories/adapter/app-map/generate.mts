// Blink's app map, generated from the app's source: the navigators and their screens
// (app/navigation/root-navigator.tsx), titles and tab labels from the English strings, the
// controls each screen hosts, and the hand-written overlay (app-map.overrides.json).
// `node user-stories/adapter/app-map/main.mts` writes user-stories/adapter/app-map.json;
// `--check` fails when it is not what the source gives (make ci).
import type { AppMapData } from '../../../tools/story-contract/src/dsl/index.mts';
import { jsonAppMap } from '../../../tools/story-contract/src/testing/index.mts';
import { parseModule } from './ast.mts';
import { buildAppMap, edgesOf, hostsOf } from './build.mts';
import { importDistances, moduleGraph, type SourceReader } from './modules.mts';
import { readNavigation } from './navigators.mts';
import { parseOverrides } from './overrides.mts';
import { triggersOf } from './triggers.mts';

export const NAVIGATION = 'app/navigation/root-navigator.tsx';
export const OUTPUT = 'user-stories/adapter/app-map.json';
export const OVERRIDES = 'user-stories/adapter/app-map.overrides.json';

export type Strings = (key: string) => string;

const required = (read: SourceReader, file: string): string => {
  const text = read(file);
  if (text === null) throw new Error(`${file} is missing`);
  return text;
};

/** The map the app's source and the overlay give, checked as the library reads it. */
export const generateAppMap = (read: SourceReader, string: Strings): AppMapData => {
  const modules = moduleGraph(read);
  const navigation = readNavigation(parseModule(required(read, NAVIGATION)));
  const routes = new Set(navigation.screens.map((screen) => screen.route));
  const overrides = parseOverrides(JSON.parse(required(read, OVERRIDES)), { routes, string });
  const distances = new Map(
    navigation.screens.flatMap((screen) => {
      const file =
        screen.component === null ? null : modules.componentOf(NAVIGATION, screen.component);
      return file === null ? [] : [[screen.route, importDistances(modules, file)] as const];
    }),
  );
  const edges = edgesOf(hostsOf(distances), (file) => triggersOf(modules.treeOf(file) as never));
  const map = buildAppMap({
    navigation,
    edges: edges.filter((edge) => routes.has(edge.route)),
    overrides,
    string,
  });
  jsonAppMap(map);
  return map;
};

export const renderAppMap = (map: AppMapData): string => `${JSON.stringify(map, null, 2)}\n`;

/**
 * How many screens there are, how many have a path (for some kind of account, or any), and
 * how many of those the overlay gives.
 */
export const summary = (map: AppMapData, overridden: ReadonlySet<string>): string => {
  const navigable = jsonAppMap(map);
  const namespaces = [null, ...navigable.namespaces()];
  const reachable = map.screens.filter((screen) =>
    namespaces.some((namespace) => navigable.navigate(screen.route, namespace).kind === 'route'),
  );
  const fromOverlay = reachable.filter((screen) => overridden.has(screen.route)).length;
  return `${map.screens.length} screens: ${reachable.length} reachable, ${reachable.length - fromOverlay} derived from the source and ${fromOverlay} from the overrides`;
};

export type Io = {
  readonly read: SourceReader;
  readonly write: (file: string, text: string) => void;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
};

/** Writes the map, or under `--check` fails when the committed one differs; the exit code. */
export const runAppMap = (args: readonly string[], io: Io, string: Strings): number => {
  const unknown = args.find((arg) => arg !== '--check');
  if (unknown !== undefined) {
    io.err(`usage: main.mts [--check] (not ${unknown})`);
    return 2;
  }
  const map = generateAppMap(io.read, string);
  const text = renderAppMap(map);
  const overlay = JSON.parse(required(io.read, OVERRIDES)) as {
    screens?: Record<string, { reach?: unknown }>;
  };
  const overridden = new Set(
    Object.entries(overlay.screens ?? {}).flatMap(([route, item]) => (item.reach ? [route] : [])),
  );
  if (!args.includes('--check')) {
    io.write(OUTPUT, text);
    io.out(`${OUTPUT}: ${summary(map, overridden)}`);
    return 0;
  }
  if (io.read(OUTPUT) === text) {
    io.out(`${OUTPUT} is up to date`);
    return 0;
  }
  io.err(
    `${OUTPUT} is not what the app's source gives: run node user-stories/adapter/app-map/main.mts`,
  );
  return 1;
};
