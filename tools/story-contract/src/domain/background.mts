import { type ConfigFields, configRecord } from './config.mts';
import { fail } from './errors.mts';
import type { NamespaceConfig } from './namespaces.mts';
import { effectiveKeywords } from './step-definition.mts';
import type { Scenario } from './story.mts';

/*
 * What a consumer requires of a story's Background, the steps every scenario of the story
 * runs first and the scene they all play in. With `required`, a story without one is invalid;
 * with `setsNamespace`, so is one whose Background has no Given the namespaces' `given` rules
 * recognise: the kind of account a story plays in is said by the story, not guessed. An
 * invalid scenario compiles to no flow and is listed with why, until the story is fixed
 * upstream.
 */

export type BackgroundConfig = {
  readonly required: boolean;
  readonly setsNamespace: boolean;
  /**
   * The Given a drafted Background sets each namespace with (`story-contract backgrounds`):
   * text the namespace's own `given` rule recognises, and the step library resolves.
   */
  readonly givens: ReadonlyMap<string, string>;
};

export const NO_BACKGROUND_RULES: BackgroundConfig = {
  required: false,
  setsNamespace: false,
  givens: new Map(),
};

const flag = (fields: ConfigFields, key: string): boolean => {
  const value = fields[key] ?? false;
  return typeof value === 'boolean'
    ? value
    : fail('config', `contract.background.${key} must be true or false`);
};

/** The namespaces the first `given` rule a text matches puts a scenario in; none when none. */
export const givenNamespaces = (text: string, namespaces: NamespaceConfig): readonly string[] =>
  namespaces.rules.find((rule) => rule.given?.test(text) === true)?.namespaces ?? [];

const givenFor = (name: string, value: unknown, namespaces: NamespaceConfig | null): string => {
  const where = `contract.background.givens.${name}`;
  if (namespaces === null || !namespaces.values.has(name))
    fail('config', `${where}: "${name}" is not a namespace of contract.namespaces`);
  if (typeof value !== 'string' || value === '')
    fail('config', `${where} must be the Given's text`);
  const set = givenNamespaces(value as string, namespaces as NamespaceConfig);
  return set.length === 1 && set[0] === name
    ? (value as string)
    : fail('config', `${where}: "${value}" is not what a given rule puts in ${name} alone`);
};

const givensOf = (raw: unknown, namespaces: NamespaceConfig | null): Map<string, string> =>
  raw === undefined
    ? new Map()
    : new Map(
        Object.entries(configRecord(raw, 'contract.background.givens')).map(([name, value]) => [
          name,
          givenFor(name, value, namespaces),
        ]),
      );

export const parseBackgroundConfig = (
  raw: unknown,
  namespaces: NamespaceConfig | null,
): BackgroundConfig => {
  if (raw === undefined) return NO_BACKGROUND_RULES;
  const fields = configRecord(raw, 'contract.background');
  const config = {
    required: flag(fields, 'required'),
    setsNamespace: flag(fields, 'setsNamespace'),
    givens: givensOf(fields.givens, namespaces),
  };
  if (config.setsNamespace && namespaces === null)
    fail('config', 'contract.background.setsNamespace needs contract.namespaces');
  return config;
};

/** The Given steps of the scenario's Background. */
const backgroundGivens = (scenario: Scenario): string[] => {
  const count = scenario.background ?? 0;
  const keywords = effectiveKeywords(scenario.steps.slice(0, count));
  return scenario.steps
    .slice(0, count)
    .filter((_, index) => keywords[index] === 'Given')
    .map((step) => step.text);
};

const setsNamespace = (givens: readonly string[], namespaces: NamespaceConfig): boolean =>
  givens.some((text) => givenNamespaces(text, namespaces).length > 0);

/** Why the scenario is invalid under the consumer's Background rules, or null when it is not. */
export const backgroundProblem = (
  scenario: Scenario,
  config: BackgroundConfig,
  namespaces: NamespaceConfig | null,
): string | null => {
  if (config.required && (scenario.background ?? 0) === 0)
    return 'the story has no Background, which every story needs (contract.background.required)';
  if (
    config.setsNamespace &&
    namespaces !== null &&
    !setsNamespace(backgroundGivens(scenario), namespaces)
  )
    return `its Background has no Given that sets the kind of ${namespaces.tag} (contract.background.setsNamespace)`;
  return null;
};
