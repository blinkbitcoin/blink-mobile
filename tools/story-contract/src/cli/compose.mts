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
import { assertOverridesUsed, overrideResolver } from '../app/override-resolver.mts';
import type { StoryScenarios } from '../app/read-stories.mts';
import type { ResolveDeps } from '../app/resolve-plans.mts';
import type { VerifyDeps } from '../app/verify-stories.mts';
import type { ImportConfig } from '../domain/config.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import type { Emitter } from '../ports/emitter.mts';
import type { Reporter } from '../ports/reporter.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { Runtime } from './runtime.mts';
import { loadAppMap, loadStepLibrary, loadStringCatalog } from './step-library.mts';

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

/**
 * The resolver chain for a contract: reviewed overrides (each checked against a scenario of
 * `stories`), then the step library with the app's strings and map, then the LLM resolver when one is
 * given, which only runtime mode with --llm does: compiling never calls one.
 */
export const resolveDeps = async (
  runtime: Runtime,
  contract: ContractConfig,
  { stories, llm }: { readonly stories: readonly StoryScenarios[]; readonly llm?: StepResolver },
): Promise<ResolveDeps> => {
  const overrides = await yamlOverrideStore({
    fs: runtime.fs,
    directory: contract.overrides,
  }).load();
  assertOverridesUsed(overrides, stories);
  const appMap = await loadAppMap(runtime, contract.appMap);
  const library = libraryStepResolver({
    definitions: await loadStepLibrary(runtime, contract.steps),
    catalog: await loadStringCatalog(runtime, contract.strings),
    appMap,
  });
  return {
    resolver: chainResolver({
      override: overrideResolver(overrides),
      library,
      ...(llm === undefined ? {} : { llm }),
    }),
    platform: contract.platform,
    noShotRules: contract.noShotRules,
    classify: await namespaceClassifier(
      { fs: runtime.fs, config: contract.namespaces, appMap },
      stories,
    ),
  };
};

/** The emitter of a contract's flows; the fixture script's path is made relative to them. */
export const flowEmitter = (contract: ContractConfig): Emitter =>
  maestroYamlEmitter({
    selectors: defaultSelectorStrategy(),
    fixtureScript: path.relative(contract.flows, contract.fixtureScript).split(path.sep).join('/'),
    namespaces: contract.namespaces === null ? null : { tag: contract.namespaces.tag },
  });

/** pending-steps.md lists the patterns seen twice or more; status.json has every one. */
export const reporters = (): Reporter[] => [
  jsonReporter(),
  markdownReporter({ minPatternCount: 2 }),
];
