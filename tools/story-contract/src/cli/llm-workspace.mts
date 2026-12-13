import path from 'node:path';
import { libraryStepResolver } from '../adapters/library-step-resolver.mts';
import { tscTypeChecker } from '../adapters/tsc-type-checker.mts';
import { renderOverride, yamlOverrideStore } from '../adapters/yaml-override-store.mts';
import { type ContextSources, renderContext, type SourceText } from '../app/proposal-prompt.mts';
import type { ProposeDeps, ProposeWorkspace } from '../app/propose-steps.mts';
import type { StoryScenarios } from '../app/read-stories.mts';
import { proposedDir } from '../app/write-proposals.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { describeFixtures, type FixtureCatalog } from '../domain/fixture-catalog.mts';
import { flowName } from '../domain/flows.mts';
import { relativeSpecifier } from '../domain/paths.mts';
import type { ImportSource } from '../domain/proposal-module.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import type { StepDefinition } from '../domain/step-definition.mts';
import { toText } from '../domain/text.mts';
import type { AppMap } from '../ports/app-map.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { LIBRARY_ROOT } from './llm.mts';
import type { Runtime } from './runtime.mts';
import {
  loadAppMap,
  loadFixtureCatalog,
  loadStepLibrary,
  loadStringCatalog,
} from './step-library.mts';

/*
 * What the proposer works from, read once per run: the DSL as the library documents and types
 * it, the consumer's step library and the helper modules it imports, the app's strings and
 * map, the existing overrides and the scenarios' hashes; and the adapters that check a proposal.
 */

const DSL = path.join(LIBRARY_ROOT, 'src/dsl/index.mts');
const TESTING = path.join(LIBRARY_ROOT, 'src/testing/index.mts');

/** The library's own documentation and types of the DSL, sent as the reference. */
export const REFERENCE = [
  'docs/steps.md',
  'src/dsl/actions.mts',
  'src/dsl/steps.mts',
  'src/domain/step-definition.mts',
  'src/domain/ir.mts',
  'src/domain/requirements.mts',
];

const STEP_MODULE = /^[^/]+\.mts$/;
const RELATIVE_IMPORT = /from\s+'(\.\.?\/[^']+)'/g;

const readText = async (runtime: Runtime, file: string): Promise<string> =>
  toText((await runtime.fs.read(file)) ?? new Uint8Array());

const stepModules = async (runtime: Runtime, directory: string): Promise<SourceText[]> => {
  const files = (await runtime.fs.list(directory)).filter(
    (file) => STEP_MODULE.test(file) && !file.endsWith('.test.mts'),
  );
  return Promise.all(
    files.map(async (name) => ({ name, text: await readText(runtime, `${directory}/${name}`) })),
  );
};

/** The consumer modules the step library imports from, the DSL aside, as absolute paths. */
const helperFiles = (directory: string, modules: readonly SourceText[]): string[] => [
  ...new Set(
    modules
      .flatMap((module) =>
        [...module.text.matchAll(RELATIVE_IMPORT)].map((match) => match[1] as string),
      )
      .map((specifier) => path.resolve(directory, specifier))
      .filter((file) => file !== DSL),
  ),
];

const importSource = async (
  runtime: Runtime,
  from: string,
  file: string,
): Promise<ImportSource> => {
  const namespace = (await runtime.loadModule(file)) as Readonly<Record<string, unknown>>;
  return {
    specifier: relativeSpecifier(from, file),
    names: Object.keys(namespace).filter((name) => name !== 'default'),
  };
};

export type Library = {
  readonly definitions: readonly StepDefinition[];
  readonly catalog: StringCatalog;
  readonly appMap: AppMap;
  /** What the consumer's fixtures make, or null when it keeps no catalog. */
  readonly fixtures: FixtureCatalog | null;
  readonly context: string;
  readonly sources: readonly ImportSource[];
};

/** The step library, its strings and map, the shared context and what a proposal may import. */
export const loadLibrary = async (runtime: Runtime, contract: ContractConfig): Promise<Library> => {
  const library = await stepModules(runtime, contract.steps);
  const helpers = helperFiles(contract.steps, library);
  const catalog = await loadStringCatalog(runtime, contract.strings);
  const appMap = await loadAppMap(runtime, contract.appMap);
  const fixtures = await loadFixtureCatalog(runtime, contract.fixtureCatalog);
  const sources: ContextSources = {
    reference: await Promise.all(
      REFERENCE.map(async (name) => ({
        name,
        text: await readText(runtime, path.join(LIBRARY_ROOT, name)),
      })),
    ),
    helpers: await Promise.all(
      helpers.map(async (file) => ({
        name: path.basename(file),
        text: await readText(runtime, file),
      })),
    ),
    library,
    strings: catalog.strings(),
    appMap: appMap.describe(),
    fixtures: fixtures === null ? '' : describeFixtures(fixtures),
  };
  const proposed = proposedDir(contract.steps);
  return {
    definitions: await loadStepLibrary(runtime, contract.steps),
    catalog,
    appMap,
    fixtures,
    context: renderContext(sources),
    sources: await Promise.all(
      [DSL, ...helpers].map((file) => importSource(runtime, proposed, file)),
    ),
  };
};

export const proposeDeps = (
  runtime: Runtime,
  proposer: LlmProposer,
  library: Library,
): ProposeDeps => ({
  fs: runtime.fs,
  proposer,
  renderOverride,
  typeChecker: tscTypeChecker({
    runner: runtime.runner,
    fs: runtime.fs,
    tsc: path.join(LIBRARY_ROOT, 'node_modules/.bin/tsc'),
    typeRoots: path.join(LIBRARY_ROOT, 'node_modules/@types'),
  }),
  loader: {
    load: async (file) => (await runtime.loadFresh(file)) as Readonly<Record<string, unknown>>,
  },
  resolverFor: (definitions) =>
    libraryStepResolver({
      definitions,
      catalog: library.catalog,
      appMap: library.appMap,
      fixtures: library.fixtures,
    }),
});

export type WorkspaceInput = {
  readonly contract: ContractConfig;
  readonly outputDir: string;
  readonly stories: readonly StoryScenarios[];
  readonly outcomes: readonly ScenarioOutcome[];
};

export const proposeWorkspace = async (
  runtime: Runtime,
  library: Library,
  { contract, outputDir, stories, outcomes }: WorkspaceInput,
): Promise<ProposeWorkspace> => {
  const overrides = await yamlOverrideStore({
    fs: runtime.fs,
    directory: contract.overrides,
  }).load();
  return {
    dirs: {
      steps: contract.steps,
      overrides: contract.overrides,
      testing: TESTING,
      strings: contract.strings,
      appMap: contract.appMap,
    },
    requests: {
      outputDir,
      entries: new Map(stories.map((story) => [story.entry.id, story.entry])),
      context: library.context,
    },
    sources: library.sources,
    live: library.definitions,
    catalog: library.catalog,
    fixtures: library.fixtures,
    existingOverrides: new Set(overrides.map((override) => override.file)),
    hashes: new Map(
      stories.flatMap(({ entry, scenarios }) =>
        scenarios.map((scenario) => [flowName(entry.id, scenario.slug), scenario.hash] as const),
      ),
    ),
    outcomes,
  };
};
