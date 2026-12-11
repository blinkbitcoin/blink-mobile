import { fail } from './errors.mts';
import { type NamespaceConfig, type NamespaceRule, UNCLASSIFIED } from './namespaces.mts';
import { listLines } from './text.mts';

/*
 * Which namespace a scenario is in: the reviewed overlay's entry for it, else the first rule
 * that matches it, else unclassified. An overlay entry is pinned to the scenario's hash, as
 * an override is: once the scenario changes upstream, classifying fails naming it until
 * someone reviews it again.
 */

/** What a rule or a reviewer reads a scenario's namespace from. */
export type ScenarioFacts = {
  /** `<story id>--<slug>`: the scenario's flow and override name. */
  readonly key: string;
  readonly hash: string;
  readonly area: string;
  readonly tags: readonly string[];
  /** The Feature line, `As a …, I want …, so that …`. */
  readonly feature: string;
  readonly scenario: string;
  /** The steps whose effective keyword is Given, as written. */
  readonly givens: readonly string[];
};

/** A scenario's namespace and what decided it (`overlay`, `rule: <name>`), or null for neither. */
export type Classification = { readonly namespace: string | null; readonly by: string | null };

/** For a consumer without namespaces: every scenario in none. */
export const NO_NAMESPACE: Classification = { namespace: null, by: null };

export type OverlayEntry = {
  readonly namespace: string;
  readonly hash: string;
  /** The reviewer's reason, kept for the next one. */
  readonly why: string;
};

/** The reviewed overlay: an entry per scenario key. */
export type NamespaceOverlay = ReadonlyMap<string, OverlayEntry>;

type Fields = Readonly<Record<string, unknown>>;

const record = (value: unknown, where: string, file: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : fail('config', `${file}: ${where} must be an object`);

const toEntry = (config: NamespaceConfig, file: string, [key, raw]: [string, unknown]) => {
  const fields = record(raw, key, file);
  const { namespace, hash, why } = fields;
  if (typeof namespace !== 'string' || !config.values.has(namespace))
    fail('config', `${file}: ${key} names no namespace: "${String(namespace)}"`);
  if (typeof hash !== 'string' || !hash.startsWith('sha256:'))
    fail('config', `${file}: ${key} needs the scenario hash it was reviewed against`);
  const entry: OverlayEntry = { namespace, hash, why: typeof why === 'string' ? why : '' };
  return [key, entry] as const;
};

/** The overlay file's content; a missing file is an empty overlay. */
export const parseNamespaceOverlay = (
  config: NamespaceConfig,
  file: string,
  raw: unknown,
): NamespaceOverlay => {
  if (raw === null) return new Map();
  const scenarios = record(record(raw, 'the file', file).scenarios ?? {}, 'scenarios', file);
  return new Map(Object.entries(scenarios).map((item) => toEntry(config, file, item)));
};

/** The texts of a scenario each matched field of a rule tests: one of them must match. */
const FIELDS: Readonly<
  Record<'given' | 'tag' | 'feature' | 'scenario', (facts: ScenarioFacts) => readonly string[]>
> = {
  given: (facts) => facts.givens,
  tag: (facts) => facts.tags,
  feature: (facts) => [facts.feature],
  scenario: (facts) => [facts.scenario],
};

const ruleMatches = (rule: NamespaceRule, facts: ScenarioFacts): boolean =>
  (rule.area === null || rule.area === facts.area) &&
  Object.entries(FIELDS).every(([field, texts]) => {
    const pattern = rule[field as keyof typeof FIELDS];
    return pattern === null || texts(facts).some((text) => pattern.test(text));
  });

const fromOverlay = (overlay: NamespaceOverlay, facts: ScenarioFacts): Classification | null => {
  const entry = overlay.get(facts.key);
  if (entry === undefined) return null;
  if (entry.hash !== facts.hash)
    fail(
      'stale-override',
      `the namespace overlay's ${facts.key} was reviewed against ${entry.hash}, but the scenario is now ${facts.hash}: review it again and update its hash`,
    );
  return { namespace: entry.namespace, by: 'overlay' };
};

/** The scenario's namespace: the overlay's, else the first matching rule's, else unclassified. */
export const classify =
  (config: NamespaceConfig, overlay: NamespaceOverlay) =>
  (facts: ScenarioFacts): Classification => {
    const reviewed = fromOverlay(overlay, facts);
    if (reviewed !== null) return reviewed;
    const rule = config.rules.find((item) => ruleMatches(item, facts));
    return rule === undefined
      ? { namespace: UNCLASSIFIED, by: null }
      : { namespace: rule.namespace, by: `rule: ${rule.name}` };
  };

/** Fails on overlay entries no scenario has, such as ones left by a renamed scenario. */
export const assertOverlayUsed = (overlay: NamespaceOverlay, keys: ReadonlySet<string>): void => {
  const orphans = [...overlay.keys()].filter((key) => !keys.has(key));
  if (orphans.length > 0)
    fail(
      'invalid-override',
      `the namespace overlay classifies no such scenario (renamed or removed?):\n${listLines(orphans)}`,
    );
};
