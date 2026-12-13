import path from 'node:path';
import { type ImportConfig, parseImportConfig } from '../domain/config.mts';
import { type ContractConfig, parseContractConfig } from '../domain/contract-config.mts';
import type { CoverageConfig } from '../domain/coverage-config.mts';
import { fail } from '../domain/errors.mts';
import { type CliArgs, USAGE } from './args.mts';
import type { Runtime } from './runtime.mts';

export type LoadedConfig = {
  readonly config: ImportConfig;
  readonly outputDir: string;
  /** The `contract` section with its paths made absolute, or null when there is none. */
  readonly contract: ContractConfig | null;
  /** The config module's directory, which its relative paths start from. */
  readonly base: string;
};

/** A module's default export; a module that does not load is a config error naming it. */
export const loadDefault = async (runtime: Runtime, file: string): Promise<unknown> => {
  try {
    return ((await runtime.loadModule(file)) as { default?: unknown }).default;
  } catch (error) {
    return fail('config', `cannot load ${file}: ${(error as Error).message}`);
  }
};

const absoluteCoverage = (at: (relative: string) => string, coverage: CoverageConfig) => {
  const optional = (relative: string | null) => (relative === null ? null : at(relative));
  return {
    ...coverage,
    root: at(coverage.root),
    storyScript: at(coverage.storyScript),
    raw: at(coverage.raw),
    out: at(coverage.out),
    decisions: at(coverage.decisions),
    jest: optional(coverage.jest),
    knip: optional(coverage.knip),
  };
};

const absolute = (base: string, contract: ContractConfig): ContractConfig => {
  const at = (relative: string): string => path.resolve(base, relative);
  return {
    ...contract,
    steps: at(contract.steps),
    strings: contract.strings === null ? null : at(contract.strings),
    appMap: contract.appMap === null ? null : at(contract.appMap),
    overrides: at(contract.overrides),
    reports: at(contract.reports),
    flows: at(contract.flows),
    fixtureScript: at(contract.fixtureScript),
    fixtures: contract.fixtures === null ? null : at(contract.fixtures),
    fixtureCatalog: contract.fixtureCatalog === null ? null : at(contract.fixtureCatalog),
    declinedPatterns: contract.declinedPatterns === null ? null : at(contract.declinedPatterns),
    fixtureFlows: Object.fromEntries(
      Object.entries(contract.fixtureFlows).map(([name, flow]) => [name, at(flow)]),
    ),
    llmCache: at(contract.llmCache),
    coverage: contract.coverage === null ? null : absoluteCoverage(at, contract.coverage),
    namespaces:
      contract.namespaces === null
        ? null
        : { ...contract.namespaces, overrides: at(contract.namespaces.overrides) },
  };
};

/** Loads the consumer's config module; the paths in it are relative to the module. */
export const loadConfig = async (runtime: Runtime, configPath: string): Promise<LoadedConfig> => {
  const file = path.resolve(runtime.cwd, configPath);
  const raw = await loadDefault(runtime, file);
  const config = parseImportConfig(raw);
  const base = path.dirname(file);
  const contract = (raw as { contract?: unknown }).contract;
  return {
    config,
    base,
    outputDir: path.resolve(base, config.outputDir),
    contract: contract === undefined ? null : absolute(base, parseContractConfig(contract)),
  };
};

/** The config `--config` names; every command but help needs one. */
export const configOf = (args: CliArgs, runtime: Runtime): Promise<LoadedConfig> =>
  loadConfig(
    runtime,
    args.config ?? fail('usage', `${args.command} needs --config <path>\n\n${USAGE}`),
  );
