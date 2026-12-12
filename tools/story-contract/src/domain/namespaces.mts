import { type ConfigFields, configRecord, configText } from './config.mts';
import { fail } from './errors.mts';
import type { PlanFixture } from './ir.mts';
import { type Requirement, type RequirementKind, requirementKind } from './requirements.mts';
import { escapeRegex } from './text.mts';

/*
 * Namespaces split a consumer's scenarios by a state the app starts in, such as the kind of
 * account (custodial, non-custodial, logged out). It is read first from a reviewed overlay
 * (one entry per scenario, pinned to its hash), then from the consumer's rules, matched
 * against the scenario's Given steps, its Feature line, its name, its tags (the story's and
 * the scenario's own: where upstream tags the kind, a rule per tag reads it) and its area. A
 * scenario neither classifies is unclassified, reported and never guessed; with `required`,
 * it is invalid, with no flow, until the story says.
 *
 * A scenario is classified into a set of namespaces, not one: the same behaviour in two kinds
 * of account is verified in each of them, as one variant per namespace with its own flow,
 * status and fixture. There is no namespace for "any": the set names every one it holds in.
 */

/** Where an unclassified scenario's flow goes; no namespace may take the name. */
export const UNCLASSIFIED = 'unclassified';

/** A rule: when every field it has matches, the scenario is in its namespaces. First wins. */
export type NamespaceRule = {
  /** Named in the reports as what classified a scenario. */
  readonly name: string;
  /** The namespaces the scenario runs in, in the config's order. */
  readonly namespaces: readonly string[];
  /** Matches any step whose effective keyword is Given. */
  readonly given: RegExp | null;
  /** Matches the Feature line (`As a non-custodial user, I want …`). */
  readonly feature: RegExp | null;
  readonly scenario: RegExp | null;
  /** Matches any tag of the story or the scenario, with its `@`. */
  readonly tag: RegExp | null;
  readonly area: string | null;
};

export type NamespaceConfig = {
  /** The tag a flow carries its namespace in: `account` → `account:custodial`. */
  readonly tag: string;
  /** Each namespace and what it means, in order; the meaning is the classifier's guide. */
  readonly values: ReadonlyMap<string, string>;
  /** What every variant in a namespace needs, such as a non-custodial wallet's credentials. */
  readonly requires: ReadonlyMap<string, readonly RequirementKind[]>;
  readonly rules: readonly NamespaceRule[];
  /** Whether a scenario nothing classifies is invalid, rather than one variant unclassified. */
  readonly required: boolean;
  /** The reviewed overlay (JSON), relative to the config module. */
  readonly overrides: string;
  /**
   * The fixture a variant starts in, and the parameter it is told its namespace in: by
   * default named after the tag, with `namespace` (`account { namespace: custodial }`).
   */
  readonly fixture: { readonly name: string; readonly param: string };
};

const NAME = /^[a-z0-9][a-z0-9-]*$/;

const invalid = (why: string): never => fail('config', `contract.namespaces: ${why}`);

const asList = (raw: unknown): readonly unknown[] => {
  if (typeof raw === 'string') return [raw];
  return Array.isArray(raw) ? raw : [];
};

/** Why the value is no set of the declared namespaces (a name, or a list of them), or null. */
export const namespaceSetProblem = (
  values: ReadonlyMap<string, string>,
  raw: unknown,
): string | null => {
  const list = asList(raw);
  if (list.length === 0) return 'must name a namespace, or a list of them';
  const unknown = list.find((item) => typeof item !== 'string' || !values.has(item));
  return unknown === undefined ? null : `names no namespace: "${String(unknown)}"`;
};

/** The namespaces a checked set names, each once, in the config's order. */
export const namespaceSet = (values: ReadonlyMap<string, string>, raw: unknown): string[] => {
  const list = asList(raw);
  return [...values.keys()].filter((name) => list.includes(name));
};

/** A rule field: a string matches as a case-blind substring, a RegExp as it is. */
const matcher = (value: unknown, where: string): RegExp | null => {
  if (value === undefined) return null;
  if (value instanceof RegExp) return value;
  return typeof value === 'string' && value !== ''
    ? new RegExp(escapeRegex(value), 'i')
    : invalid(`${where} must be text or a RegExp`);
};

const MATCHED = ['given', 'feature', 'scenario', 'tag'] as const;

const toRule = (values: ReadonlyMap<string, string>, raw: unknown, index: number) => {
  const where = `rules[${index}]`;
  const fields = configRecord(raw, `contract.namespaces.${where}`);
  const problem = namespaceSetProblem(values, fields.namespaces);
  if (problem !== null) invalid(`${where}.namespaces ${problem}`);
  const rule: NamespaceRule = {
    name: typeof fields.name === 'string' ? fields.name : `rule ${index + 1}`,
    namespaces: namespaceSet(values, fields.namespaces),
    given: matcher(fields.given, `${where}.given`),
    feature: matcher(fields.feature, `${where}.feature`),
    scenario: matcher(fields.scenario, `${where}.scenario`),
    tag: matcher(fields.tag, `${where}.tag`),
    area: fields.area === undefined ? null : configText(fields, 'area'),
  };
  const empty = MATCHED.every((key) => rule[key] === null) && rule.area === null;
  return empty
    ? invalid(`${where} matches nothing: give it given, feature, scenario, tag or area`)
    : rule;
};

const valuesOf = (fields: ConfigFields): Map<string, string> => {
  const values = Object.entries(configRecord(fields.values, 'contract.namespaces.values'));
  if (values.length === 0) invalid('values must name at least one namespace');
  for (const [name, meaning] of values) {
    if (!NAME.test(name) || name === UNCLASSIFIED) invalid(`"${name}" is not a namespace name`);
    if (typeof meaning !== 'string' || meaning === '')
      invalid(`values.${name} must say what the namespace means`);
  }
  return new Map(values as [string, string][]);
};

const requiresOf = (values: ReadonlyMap<string, string>, raw: unknown) => {
  const entries = Object.entries(raw === undefined ? {} : configRecord(raw, 'requires'));
  return new Map(
    entries.map(([name, kinds]) => {
      if (!values.has(name)) invalid(`requires names no namespace: "${name}"`);
      if (!Array.isArray(kinds)) invalid(`requires.${name} must be a list of requirements`);
      const where = `contract.namespaces.requires.${name}`;
      return [name, (kinds as unknown[]).map((kind) => requirementKind(kind, where))] as const;
    }),
  );
};

const fixtureOf = (tag: string, raw: unknown) => {
  const fields = raw === undefined ? {} : configRecord(raw, 'contract.namespaces.fixture');
  return {
    name: configText(fields, 'name', tag),
    param: configText(fields, 'param', 'namespace'),
  };
};

export const parseNamespaceConfig = (raw: unknown): NamespaceConfig | null => {
  if (raw === undefined) return null;
  const fields = configRecord(raw, 'contract.namespaces');
  const values = valuesOf(fields);
  const rules = fields.rules ?? [];
  if (!Array.isArray(rules)) invalid('rules must be a list');
  const tag = configText(fields, 'tag');
  const required = fields.required ?? false;
  if (typeof required !== 'boolean') invalid('required must be true or false');
  return {
    tag,
    values,
    requires: requiresOf(values, fields.requires),
    rules: (rules as readonly unknown[]).map((rule, index) => toRule(values, rule, index)),
    required: required as boolean,
    overrides: configText(fields, 'overrides'),
    fixture: fixtureOf(tag, fields.fixture),
  };
};

/** One namespace a scenario runs in: what it needs there, and the fixture that sets it up. */
export type Variant = {
  readonly namespace: string | null;
  readonly requirements: readonly Requirement[];
  readonly fixture: PlanFixture;
};

/**
 * What a variant in the namespace brings: the config's requirements for it and a fixture
 * request in it. None for a consumer without namespaces, or for an unclassified scenario.
 */
export const variantOf =
  (config: NamespaceConfig | null) =>
  (namespace: string | null): Variant => {
    if (config === null || namespace === null || !config.values.has(namespace))
      return { namespace, requirements: [], fixture: null };
    return {
      namespace,
      requirements: (config.requires.get(namespace) ?? []).map((kind) => ({
        kind,
        reason: `the ${namespace} namespace`,
      })),
      // The config's fixture (by default named after the tag), told the namespace.
      fixture: { name: config.fixture.name, params: { [config.fixture.param]: namespace } },
    };
  };
