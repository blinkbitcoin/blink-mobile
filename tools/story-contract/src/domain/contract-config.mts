import { type BackgroundConfig, parseBackgroundConfig } from './background.mts';
import { type ConfigFields, configRecord, configText } from './config.mts';
import { type CoverageConfig, parseCoverageConfig } from './coverage-config.mts';
import { fail } from './errors.mts';
import { DEFAULT_PROVIDER_ORDER } from './llm.mts';
import { type NamespaceConfig, parseNamespaceConfig } from './namespaces.mts';
import type { NoShotRule } from './no-shot-rules.mts';
import { categoryOf, requirementKind } from './requirements.mts';

/**
 * The `contract` section of a consumer's config: where its step library, app strings,
 * overrides, reports and compiled flows are, relative to the config module.
 */
export type ContractConfig = {
  /** The platform flows run on; a `platform:<other>` requirement blocks a scenario. */
  readonly platform: string;
  /**
   * The backends and credentials the setup the flows run against has (`credentials:breez`):
   * a variant needing them is ready, not blocked. Said here, not sensed, so a compile gives
   * the same flows on every machine; a run without them fails the flows that need them.
   */
  readonly available: ReadonlySet<string>;
  /** A directory of step-definition modules, each default-exporting a list of `step(…)`s. */
  readonly steps: string;
  /** A module whose default export holds the app's UI strings; null skips the text check. */
  readonly strings: string | null;
  /**
   * A module whose default export is the app map (`src/domain/app-map.mts`): the screens a
   * step's `navigateTo` reaches. Null: none, and every navigation step is declined.
   */
  readonly appMap: string | null;
  readonly overrides: string;
  readonly reports: string;
  /** Where `compile` writes the flows; the directory is the compiler's alone. */
  readonly flows: string;
  /** The script flows run to set up a fixture (the consumer's, phase 3). */
  readonly fixtureScript: string;
  /** The module whose default export is the consumer's fixtures by name; null for none. */
  readonly fixtures: string | null;
  /**
   * The module whose default export says what each fixture makes and the parameters it takes
   * (`fixture-catalog.mts`): what `propose` tells the model and holds proposals to; null for none.
   */
  readonly fixtureCatalog: string | null;
  /**
   * A JSON file of step patterns a reviewer declined, each with why (`declined.mts`), which
   * `propose` leaves out; null for none.
   */
  readonly declinedPatterns: string | null;
  /** The flow each fixture's script is followed by, by fixture name (`maestro-yaml-emitter`). */
  readonly fixtureFlows: Readonly<Record<string, string>>;
  /** How `run` runs the flows. */
  readonly run: RunConfig;
  readonly noShotRules: readonly NoShotRule[];
  /**
   * How scenarios split by a state the stories do not tag (`namespaces.mts`), such as the
   * kind of account; null: they do not, and flows sit directly under their area.
   */
  readonly namespaces: NamespaceConfig | null;
  /** What a story's Background must be; by default nothing. */
  readonly background: BackgroundConfig;
  /** E2E coverage (`coverage-config.mts`); null: none is collected, and flows say no story. */
  readonly coverage: CoverageConfig | null;
  /** The order `--provider auto` tries the subscription CLIs in. */
  readonly llmProviders: readonly string[];
  /** Where LLM answers are cached, keyed by their request; meant to be ignored by git. */
  readonly llmCache: string;
  /**
   * The consumer's formatter, as a command and its arguments, run in the config's directory
   * with the files appended: `accept` formats what it moves into the library. Null: none.
   */
  readonly format: readonly string[] | null;
};

export type RunConfig = {
  /** The Maestro CLI. */
  readonly command: string;
  /** Passed to every flow as `-e NAME=value`. */
  readonly env: Readonly<Record<string, string>>;
  /** Taken from the environment `run` runs in and passed the same way; each must be set. */
  readonly passEnv: readonly string[];
};

const DEFAULTS = {
  platform: 'android',
  steps: 'adapter/steps',
  overrides: 'overrides',
  reports: 'reports',
  fixtureScript: 'adapter/fixtures/run-fixture.js',
  llmCache: '.cache/llm',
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

const textList = (value: unknown, key: string, fallback: readonly string[]): string[] => {
  if (value === undefined) return [...fallback];
  const list = Array.isArray(value) ? value : [];
  return list.length > 0 && list.every((item) => typeof item === 'string')
    ? list
    : fail('config', `contract.${key} must be a list of names`);
};

/** What `available` may name: what a setup can have, never a device or a platform. */
const SUPPLIED: ReadonlySet<string> = new Set(['backend', 'credentials']);

const availableOf = (value: unknown): ReadonlySet<string> => {
  if (value === undefined) return new Set();
  if (!Array.isArray(value)) return fail('config', 'contract.available must be a list');
  return new Set(
    value.map((item) => {
      const kind = requirementKind(item, 'contract.available');
      return SUPPLIED.has(categoryOf(kind))
        ? kind
        : fail(
            'config',
            `contract.available: "${kind}" is a device or platform, not something a setup has`,
          );
    }),
  );
};

const textRecord = (value: unknown, key: string): Record<string, string> => {
  if (value === undefined) return {};
  const fields = configRecord(value, `contract.${key}`);
  return Object.fromEntries(Object.keys(fields).map((name) => [name, configText(fields, name)]));
};

const runConfig = (value: unknown): RunConfig => {
  const fields = value === undefined ? {} : configRecord(value, 'contract.run');
  return {
    command: configText(fields, 'command', 'maestro'),
    env: textRecord(fields.env, 'run.env'),
    passEnv: textList(fields.passEnv, 'run.passEnv', []),
  };
};

export const parseContractConfig = (raw: unknown): ContractConfig => {
  const fields = configRecord(raw, 'contract');
  const namespaces = parseNamespaceConfig(fields.namespaces);
  return {
    platform: configText(fields, 'platform', DEFAULTS.platform),
    available: availableOf(fields.available),
    steps: configText(fields, 'steps', DEFAULTS.steps),
    strings: optionalText(fields, 'strings'),
    appMap: optionalText(fields, 'appMap'),
    overrides: configText(fields, 'overrides', DEFAULTS.overrides),
    reports: configText(fields, 'reports', DEFAULTS.reports),
    flows: configText(fields, 'flows'),
    fixtureScript: configText(fields, 'fixtureScript', DEFAULTS.fixtureScript),
    fixtures: optionalText(fields, 'fixtures'),
    fixtureCatalog: optionalText(fields, 'fixtureCatalog'),
    declinedPatterns: optionalText(fields, 'declinedPatterns'),
    fixtureFlows: textRecord(fields.fixtureFlows, 'fixtureFlows'),
    run: runConfig(fields.run),
    noShotRules: noShotRules(fields.noShots),
    namespaces,
    background: parseBackgroundConfig(fields.background, namespaces),
    coverage: parseCoverageConfig(fields.coverage),
    llmProviders: textList(fields.llmProviders, 'llmProviders', DEFAULT_PROVIDER_ORDER),
    llmCache: configText(fields, 'llmCache', DEFAULTS.llmCache),
    format: fields.format === undefined ? null : textList(fields.format, 'format', []),
  };
};
