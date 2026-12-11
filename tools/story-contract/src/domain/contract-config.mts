import { type ConfigFields, configRecord, configText } from './config.mts';
import { fail } from './errors.mts';
import type { NoShotRule } from './no-shot-rules.mts';
import { requirementKind } from './requirements.mts';

/**
 * The `contract` section of a consumer's config: where its step library, app strings,
 * overrides, reports and compiled flows are, relative to the config module.
 */
export type ContractConfig = {
  /** The platform flows run on; a `platform:<other>` requirement blocks a scenario. */
  readonly platform: string;
  /** A directory of step-definition modules, each default-exporting a list of `step(…)`s. */
  readonly steps: string;
  /** A module whose default export holds the app's UI strings; null skips the text check. */
  readonly strings: string | null;
  readonly overrides: string;
  readonly reports: string;
  /** Where `compile` writes the flows; the directory is the compiler's alone. */
  readonly flows: string;
  /** The script flows run to set up a fixture (the consumer's, phase 3). */
  readonly fixtureScript: string;
  readonly noShotRules: readonly NoShotRule[];
};

const DEFAULTS = {
  platform: 'android',
  steps: 'adapter/steps',
  overrides: 'overrides',
  reports: 'reports',
  fixtureScript: 'adapter/fixtures/run-fixture.js',
} as const;

const optionalText = (fields: ConfigFields, key: string): string | null =>
  fields[key] === undefined ? null : configText(fields, key);

const toRule = (value: unknown, index: number): NoShotRule => {
  const fields = configRecord(value, `contract.noShots[${index}]`);
  return {
    match: configText(fields, 'match'),
    requires: requirementKind(fields.requires, `contract.noShots[${index}]`),
  };
};

const noShotRules = (value: unknown): NoShotRule[] => {
  if (value === undefined) return [];
  return Array.isArray(value)
    ? value.map(toRule)
    : fail('config', 'contract.noShots must be a list of { match, requires }');
};

export const parseContractConfig = (raw: unknown): ContractConfig => {
  const fields = configRecord(raw, 'contract');
  return {
    platform: configText(fields, 'platform', DEFAULTS.platform),
    steps: configText(fields, 'steps', DEFAULTS.steps),
    strings: optionalText(fields, 'strings'),
    overrides: configText(fields, 'overrides', DEFAULTS.overrides),
    reports: configText(fields, 'reports', DEFAULTS.reports),
    flows: configText(fields, 'flows'),
    fixtureScript: configText(fields, 'fixtureScript', DEFAULTS.fixtureScript),
    noShotRules: noShotRules(fields.noShots),
  };
};
