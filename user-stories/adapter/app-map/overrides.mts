// The hand-written overlay on the generated map (app-map.overrides.json): what the source
// does not say, such as the path to a screen whose control has no translated label, the
// names stories give a screen, its landmarks, what reaching it needs, and the kinds of
// account its path holds for (story-contract namespaces). Every route it names must be one
// the navigators declare, and every text a translation key the app has.
import type { Action, Selector } from '../../../tools/story-contract/src/dsl/index.mts';

export type ScreenOverride = {
  readonly titles: readonly string[];
  /** Replaces the derived path when given; null drops it. */
  readonly reach?: { readonly from: string | null; readonly actions: readonly Action[] } | null;
  /** Replaces the derived landmarks when given. */
  readonly landmarks?: readonly Selector[];
  readonly requires: readonly string[];
  /** The namespaces (kinds of account) its path holds for; absent, every one. */
  readonly namespaces?: readonly string[];
  /**
   * The namespaces whose launch lands on it (a logged-out app opens on Get Started): for
   * them it needs no path, which comes before any other.
   */
  readonly startsIn?: readonly string[];
};

export type RequiresRule = { readonly routes: RegExp; readonly requires: readonly string[] };

export type Overrides = {
  readonly rules: readonly RequiresRule[];
  readonly screens: ReadonlyMap<string, ScreenOverride>;
};

export type OverrideContext = {
  readonly routes: ReadonlySet<string>;
  /** The app's string for a translation key; fails on a key it does not have. */
  readonly string: (key: string) => string;
};

type Fields = Readonly<Record<string, unknown>>;

const invalid = (where: string, why: string): never => {
  throw new Error(`app-map.overrides.json: ${where}: ${why}`);
};

const record = (value: unknown, where: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : invalid(where, 'must be an object');

const only = (fields: Fields, keys: readonly string[], where: string): Fields => {
  const extra = Object.keys(fields).find((key) => !keys.includes(key));
  return extra === undefined ? fields : invalid(where, `has an unknown field "${extra}"`);
};

const texts = (value: unknown, where: string): string[] => {
  if (value === undefined) return [];
  const list = Array.isArray(value) ? value : [];
  return list.length > 0 && list.every((item) => typeof item === 'string' && item !== '')
    ? list
    : invalid(where, 'must be a list of texts');
};

const one = (fields: Fields, where: string): [string, unknown] => {
  const entries = Object.entries(fields);
  return entries.length === 1
    ? (entries[0] as [string, unknown])
    : invalid(where, 'must have one field');
};

const SELECTORS: Readonly<Record<string, Selector['kind']>> = {
  text: 'text',
  a11y: 'a11yLabel',
  prefix: 'textStartsWith',
  rowPrefix: 'textStartsWith',
};

const selector = (value: unknown, where: string, context: OverrideContext): Selector => {
  const [by, key] = one(record(value, where), where);
  const kind = SELECTORS[by] ?? invalid(where, `"${by}" is not text, a11y, prefix or rowPrefix`);
  if (typeof key !== 'string') return invalid(where, 'needs a translation key');
  const resolved = context.string(key);
  return { kind, value: by === 'rowPrefix' ? `${resolved}: ` : resolved };
};

const step = (value: unknown, where: string, context: OverrideContext): Action => {
  const [kind, target] = one(record(value, where), where);
  if (kind === 'tap') return { kind, target: selector(target, `${where}.tap`, context) };
  if (kind === 'scroll') return { kind, until: selector(target, `${where}.scroll`, context) };
  return invalid(where, `"${kind}" is not tap or scroll`);
};

const route = (value: unknown, where: string, context: OverrideContext): string =>
  typeof value === 'string' && context.routes.has(value)
    ? value
    : invalid(where, `"${String(value)}" is not a route the app's navigators declare`);

const reachOf = (
  value: unknown,
  where: string,
  context: OverrideContext,
): ScreenOverride['reach'] => {
  if (value === null) return null;
  const fields = only(record(value, where), ['from', 'via'], where);
  const via = Array.isArray(fields.via) ? fields.via : invalid(`${where}.via`, 'must be a list');
  return {
    from: fields.from === null ? null : route(fields.from, `${where}.from`, context),
    actions: via.map((item, index) => step(item, `${where}.via[${index}]`, context)),
  };
};

const screenOf = (value: unknown, where: string, context: OverrideContext): ScreenOverride => {
  const fields = only(
    record(value, where),
    ['$comment', 'titles', 'reach', 'landmarks', 'requires', 'namespaces', 'startsIn'],
    where,
  );
  const landmarks = fields.landmarks === undefined ? undefined : fields.landmarks;
  return {
    titles: texts(fields.titles, `${where}.titles`),
    ...('reach' in fields ? { reach: reachOf(fields.reach, `${where}.reach`, context) } : {}),
    ...(landmarks === undefined
      ? {}
      : {
          landmarks: (Array.isArray(landmarks)
            ? landmarks
            : invalid(`${where}.landmarks`, 'must be a list')
          ).map((item, index) => selector(item, `${where}.landmarks[${index}]`, context)),
        }),
    requires: texts(fields.requires, `${where}.requires`),
    ...(fields.namespaces === undefined
      ? {}
      : { namespaces: texts(fields.namespaces, `${where}.namespaces`) }),
    ...(fields.startsIn === undefined
      ? {}
      : { startsIn: texts(fields.startsIn, `${where}.startsIn`) }),
  };
};

const ruleOf = (value: unknown, where: string): RequiresRule => {
  const fields = only(record(value, where), ['routes', 'requires'], where);
  if (typeof fields.routes !== 'string') return invalid(`${where}.routes`, 'must be a pattern');
  return {
    routes: new RegExp(fields.routes),
    requires: texts(fields.requires, `${where}.requires`),
  };
};

/** The overlay, checked against the app's routes and strings. */
export const parseOverrides = (raw: unknown, context: OverrideContext): Overrides => {
  const fields = only(record(raw, 'the file'), ['$comment', 'requires', 'screens'], 'the file');
  const rules = Array.isArray(fields.requires) ? fields.requires : [];
  const screens = Object.entries(record(fields.screens ?? {}, 'screens'));
  return {
    rules: rules.map((rule, index) => ruleOf(rule, `requires[${index}]`)),
    screens: new Map(
      screens.map(([name, value]) => [
        route(name, `screens.${name}`, context),
        screenOf(value, `screens.${name}`, context),
      ]),
    ),
  };
};
