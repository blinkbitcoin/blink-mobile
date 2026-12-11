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

export type BackgroundConfig = { readonly required: boolean; readonly setsNamespace: boolean };

export const NO_BACKGROUND_RULES: BackgroundConfig = { required: false, setsNamespace: false };

const flag = (fields: ConfigFields, key: string): boolean => {
  const value = fields[key] ?? false;
  return typeof value === 'boolean'
    ? value
    : fail('config', `contract.background.${key} must be true or false`);
};

export const parseBackgroundConfig = (
  raw: unknown,
  namespaces: NamespaceConfig | null,
): BackgroundConfig => {
  if (raw === undefined) return NO_BACKGROUND_RULES;
  const fields = configRecord(raw, 'contract.background');
  const config = {
    required: flag(fields, 'required'),
    setsNamespace: flag(fields, 'setsNamespace'),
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
  namespaces.rules
    .flatMap((rule) => (rule.given === null ? [] : [rule.given]))
    .some((given) => givens.some((text) => given.test(text)));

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
