import path from 'node:path';
import { defaultSelectorStrategy } from '../adapters/default-selector-strategy.mts';
import { featureFileWriter } from '../adapters/feature-file-writer.mts';
import { gherkinParser } from '../adapters/gherkin-parser.mts';
import { githubMarkdownSource } from '../adapters/github-markdown-source.mts';
import { jsonReporter } from '../adapters/json-reporter.mts';
import { libraryStepResolver } from '../adapters/library-step-resolver.mts';
import { maestroYamlEmitter } from '../adapters/maestro-yaml-emitter.mts';
import { markdownReporter } from '../adapters/markdown-reporter.mts';
import { markdownStoriesParser } from '../adapters/markdown-stories-parser.mts';
import { yamlOverrideStore } from '../adapters/yaml-override-store.mts';
import { chainResolver } from '../app/chain-resolver.mts';
import type { ImportDeps } from '../app/import-stories.mts';
import { namespaceClassifier } from '../app/namespace-setup.mts';
import { overrideOrphans, overrideResolver } from '../app/override-resolver.mts';
import type { StoryScenarios } from '../app/read-stories.mts';
import type { ResolveDeps } from '../app/resolve-plans.mts';
import type { VerifyDeps } from '../app/verify-stories.mts';
import { backgroundProblem } from '../domain/background.mts';
import { namespaceProblem } from '../domain/classify.mts';
import type { ImportConfig } from '../domain/config.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { variantOf } from '../domain/namespaces.mts';
import type { Orphan } from '../domain/review.mts';
import type { Emitter } from '../ports/emitter.mts';
import type { Reporter } from '../ports/reporter.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { Runtime } from './runtime.mts';
import {
  loadAppMap,
  loadFixtureCatalog,
  loadStepLibrary,
  loadStringCatalog,
} from './step-library.mts';

/** The one place adapters are chosen and wired to the ports. */
export const importDeps = (config: ImportConfig, runtime: Runtime): ImportDeps => ({
  source: githubMarkdownSource({ ...config.source, runner: runtime.runner, fs: runtime.fs }),
  parser: markdownStoriesParser(),
  writer: featureFileWriter(),
  features: gherkinParser(),
  fs: runtime.fs,
});

export const verifyDeps = (runtime: Runtime): VerifyDeps => ({
  fs: runtime.fs,
  features: gherkinParser(),
});

export type ResolveSetup = {
  readonly deps: ResolveDeps;
  /** Reviewed entries (overrides, overlay entries) for no scenario of `stories`. */
  readonly orphans: readonly Orphan[];
};

/**
 * The resolver chain for a contract: reviewed overrides, then the step library with the
 * app's strings and map, then the LLM resolver when one is given, which only runtime mode
 * with --llm does: compiling never calls one. Reviewed entries for no scenario of `stories`
 * are listed, never fatal.
 */
export const resolveDeps = async (
  runtime: Runtime,
  contract: ContractConfig,
  { stories, llm }: { readonly stories: readonly StoryScenarios[]; readonly llm?: StepResolver },
): Promise<ResolveSetup> => {
  const overrides = await yamlOverrideStore({
    fs: runtime.fs,
    directory: contract.overrides,
  }).load();
  const appMap = await loadAppMap(runtime, contract.appMap);
  const library = libraryStepResolver({
    definitions: await loadStepLibrary(runtime, contract.steps),
    catalog: await loadStringCatalog(runtime, contract.strings),
    appMap,
    fixtures: await loadFixtureCatalog(runtime, contract.fixtureCatalog),
  });
  const classifier = await namespaceClassifier(
    { fs: runtime.fs, config: contract.namespaces, appMap },
    stories,
  );
  return {
    deps: {
      resolver: chainResolver({
        override: overrideResolver(overrides),
        library,
        ...(llm === undefined ? {} : { llm }),
      }),
      platform: contract.platform,
      available: contract.available,
      noShotRules: contract.noShotRules,
      classify: classifier.classify,
      variant: variantOf(contract.namespaces),
      invalid: (scenario, classification) =>
        backgroundProblem(scenario, contract.background, contract.namespaces) ??
        namespaceProblem(classification, contract.namespaces),
    },
    orphans: [...overrideOrphans(overrides, stories), ...classifier.orphans],
  };
};

/** A path as a flow under the flows directory names it: relative, with POSIX separators. */
const fromFlows = (contract: ContractConfig, file: string): string =>
  path.relative(contract.flows, file).split(path.sep).join('/');

/** The emitter of a contract's flows; the fixture script's and flows' paths relative to them. */
export const flowEmitter = (contract: ContractConfig): Emitter =>
  maestroYamlEmitter({
    selectors: defaultSelectorStrategy(),
    fixtureScript: fromFlows(contract, contract.fixtureScript),
    fixtureFlows: Object.fromEntries(
      Object.entries(contract.fixtureFlows).map(([name, flow]) => [
        name,
        fromFlows(contract, flow),
      ]),
    ),
    namespaces: contract.namespaces === null ? null : { tag: contract.namespaces.tag },
    storyScript:
      contract.coverage === null ? null : fromFlows(contract, contract.coverage.storyScript),
  });

/** pending-steps.md lists the patterns seen twice or more; status.json has every one. */
export const reporters = (): Reporter[] => [
  jsonReporter(),
  markdownReporter({ minPatternCount: 2 }),
];
