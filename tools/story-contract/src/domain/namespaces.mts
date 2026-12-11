import { type ConfigFields, configRecord, configText } from './config.mts';
import { fail } from './errors.mts';
import { escapeRegex } from './text.mts';

/*
 * Namespaces split a consumer's scenarios by a state the app starts in that the stories do
 * not tag, such as the kind of account (custodial, non-custodial, logged out). Nothing
 * upstream names it, so it is inferred: first from a reviewed overlay (one entry per
 * scenario, pinned to its hash), then from the consumer's rules, matched against the
 * scenario's Given steps, its Feature line, its name, its tags and its area. A scenario
 * neither classifies is unclassified, reported and never guessed.
 */

/** Where an unclassified scenario's flow goes; no namespace may take the name. */
export const UNCLASSIFIED = 'unclassified';

/** A rule: when every field it has matches, the scenario is in its namespace. First wins. */
export type NamespaceRule = {
  /** Named in the reports as what classified a scenario. */
  readonly name: string;
  readonly namespace: string;
  /** Matches any step whose effective keyword is Given. */
  readonly given: RegExp | null;
  /** Matches the Feature line (`As a non-custodial user, I want …`). */
  readonly feature: RegExp | null;
  readonly scenario: RegExp | null;
  /** Matches any tag of the story, with its `@`. */
  readonly tag: RegExp | null;
  readonly area: string | null;
};

export type NamespaceConfig = {
  /** The tag a flow carries its namespace in: `account` → `account:custodial`. */
  readonly tag: string;
  /** Each namespace and what it means, in order; the meaning is the classifier's guide. */
  readonly values: ReadonlyMap<string, string>;
  readonly rules: readonly NamespaceRule[];
  /** The reviewed overlay (JSON), relative to the config module. */
  readonly overrides: string;
};

const NAME = /^[a-z0-9][a-z0-9-]*$/;

const invalid = (why: string): never => fail('config', `contract.namespaces: ${why}`);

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
  const namespace = configText(fields, 'namespace');
  if (!values.has(namespace)) invalid(`${where} names no namespace: "${namespace}"`);
  const rule: NamespaceRule = {
    name: typeof fields.name === 'string' ? fields.name : `rule ${index + 1}`,
    namespace,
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

export const parseNamespaceConfig = (raw: unknown): NamespaceConfig | null => {
  if (raw === undefined) return null;
  const fields = configRecord(raw, 'contract.namespaces');
  const values = valuesOf(fields);
  const rules = fields.rules ?? [];
  if (!Array.isArray(rules)) invalid('rules must be a list');
  return {
    tag: configText(fields, 'tag'),
    values,
    rules: (rules as readonly unknown[]).map((rule, index) => toRule(values, rule, index)),
    overrides: configText(fields, 'overrides'),
  };
};
