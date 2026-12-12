import { fail } from './errors.mts';
import {
  type NamespaceConfig,
  type NamespaceRule,
  namespaceSet,
  namespaceSetProblem,
  UNCLASSIFIED,
} from './namespaces.mts';
import type { Orphan, Stale } from './review.mts';

/*
 * Which namespaces a scenario runs in: the reviewed overlay's entry for it, else the first
 * rule that matches it, else unclassified. An overlay entry is pinned to the scenario's hash,
 * as an override is: once the scenario changes upstream, the entry is stale and the
 * scenario's variants need review (`review.mts`) until someone reviews it again.
 */

/** What a rule or a reviewer reads a scenario's namespaces from. */
export type ScenarioFacts = {
  /** `<story id>--<slug>`: the scenario's flow and override name. */
  readonly key: string;
  readonly hash: string;
  readonly area: string;
  /** The story's tags, then the scenario's own (its Rule's, its own and its Examples'). */
  readonly tags: readonly string[];
  /** The Feature line, `As a …, I want …, so that …`. */
  readonly feature: string;
  readonly scenario: string;
  /** The steps whose effective keyword is Given, as written. */
  readonly givens: readonly string[];
};

/**
 * A scenario's namespaces (one variant each) and what decided them (`overlay`,
 * `rule: <name>`, or null). Empty for a consumer without namespaces: one variant in none.
 * A stale overlay entry still gives its namespaces, so the variants are reported in them.
 */
export type Classification = {
  readonly namespaces: readonly string[];
  readonly by: string | null;
  readonly stale: Stale | null;
};

/** For a consumer without namespaces: every scenario one variant, in none. */
export const NO_NAMESPACE: Classification = { namespaces: [], by: null, stale: null };

const UNCLASSIFIED_SCENARIO: Classification = {
  namespaces: [UNCLASSIFIED],
  by: null,
  stale: null,
};

/** The namespace of each variant: null alone for a consumer without namespaces. */
export const variantNamespaces = (classification: Classification): readonly (string | null)[] =>
  classification.namespaces.length === 0 ? [null] : classification.namespaces;

export type OverlayEntry = {
  readonly namespaces: readonly string[];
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
  const { hash, why } = fields;
  const problem = namespaceSetProblem(config.values, fields.namespaces);
  if (problem !== null) fail('config', `${file}: ${key}.namespaces ${problem}`);
  if (typeof hash !== 'string' || !hash.startsWith('sha256:'))
    fail('config', `${file}: ${key} needs the scenario hash it was reviewed against`);
  const entry: OverlayEntry = {
    namespaces: namespaceSet(config.values, fields.namespaces),
    hash,
    why: typeof why === 'string' ? why : '',
  };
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
  const stale: Stale | null =
    entry.hash === facts.hash
      ? null
      : {
          kind: 'classification',
          entry: `the namespace overlay's ${facts.key}`,
          was: entry.hash,
          now: facts.hash,
        };
  return { namespaces: entry.namespaces, by: 'overlay', stale };
};

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((name) => b.includes(name));

/**
 * The scenario's namespaces: the overlay's, else the first matching rule's, else
 * unclassified. A stale overlay entry holds the scenario for review, unless a rule now puts
 * it in the same namespaces (a Background added to the story names them): the review it had
 * still holds, and the rule says so.
 */
export const classify =
  (config: NamespaceConfig, overlay: NamespaceOverlay) =>
  (facts: ScenarioFacts): Classification => {
    const reviewed = fromOverlay(overlay, facts);
    const rule = config.rules.find((item) => ruleMatches(item, facts));
    const byRule: Classification | null =
      rule === undefined
        ? null
        : { namespaces: rule.namespaces, by: `rule: ${rule.name}`, stale: null };
    if (reviewed === null) return byRule ?? UNCLASSIFIED_SCENARIO;
    const confirmed =
      reviewed.stale !== null && byRule !== null && sameSet(byRule.namespaces, reviewed.namespaces);
    return confirmed ? { ...byRule, by: `${byRule.by}, as the overlay said` } : reviewed;
  };

/**
 * Why the scenario is invalid under the consumer's namespace rules (`required`: nothing
 * classifies it), or null when it is not.
 */
export const namespaceProblem = (
  classification: Classification,
  config: NamespaceConfig | null,
): string | null =>
  config?.required === true && classification.namespaces.includes(UNCLASSIFIED)
    ? `nothing says its kind of ${config.tag}: no namespace rule or overlay entry classifies it (contract.namespaces.required)`
    : null;

/** Overlay entries no scenario has, such as ones left by a renamed or removed scenario. */
export const overlayOrphans = (overlay: NamespaceOverlay, keys: ReadonlySet<string>): Orphan[] =>
  [...overlay.keys()]
    .filter((key) => !keys.has(key))
    .map((key) => ({ entry: `the namespace overlay's ${key}` }));
