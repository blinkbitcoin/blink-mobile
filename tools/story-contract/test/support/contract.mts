import { defaultSelectorStrategy } from '../../src/adapters/default-selector-strategy.mts';
import { gherkinParser } from '../../src/adapters/gherkin-parser.mts';
import { i18nStringCatalog } from '../../src/adapters/i18n-string-catalog.mts';
import { jsonAppMap } from '../../src/adapters/json-app-map.mts';
import { libraryStepResolver } from '../../src/adapters/library-step-resolver.mts';
import { maestroYamlEmitter } from '../../src/adapters/maestro-yaml-emitter.mts';
import { planImport } from '../../src/app/import-plan.mts';
import { readStories } from '../../src/app/read-stories.mts';
import { type ResolveDeps, resolvePlans } from '../../src/app/resolve-plans.mts';
import { NO_NAMESPACE } from '../../src/domain/classify.mts';
import { variantOf } from '../../src/domain/namespaces.mts';
import { stepDefinitionsOf } from '../../src/domain/step-definition.mts';
import type { ProcessRunner } from '../../src/ports/process-runner.mts';
import appMap from '../fixtures/contract/app-map.mts';
import assertions from '../fixtures/contract/steps/assertions.mts';
import navigation from '../fixtures/contract/steps/navigation.mts';
import strings from '../fixtures/contract/strings.mts';
import { planDeps } from './deps.mts';
import { fixtureSnapshot, type MemoryFileSystem, memoryFileSystem } from './fakes.mts';
import { fakeRuntime } from './runtime.mts';

/** Writes the imported fixture stories (shots linked, not copied) into the file system. */
export const writeImportedStories = async (fs: MemoryFileSystem, directory: string) => {
  const plan = planImport(planDeps(), await fixtureSnapshot(), { ref: 'main', shotsLimitBytes: 1 });
  for (const file of plan.files) fs.files.set(`${directory}/${file.path}`, file.bytes);
  return plan.entries;
};

/** The fixture step library, as the CLI would load it from test/fixtures/contract/steps. */
export const fixtureDefinitions = () => [
  ...stepDefinitionsOf('assertions.mts', assertions),
  ...stepDefinitionsOf('navigation.mts', navigation),
];

/** Resolve deps over the fixture library, strings and map, with the resolver given or the library's. */
export const fixtureResolveDeps = (overrides: Partial<ResolveDeps> = {}): ResolveDeps => ({
  resolver: libraryStepResolver({
    definitions: fixtureDefinitions(),
    catalog: i18nStringCatalog(strings),
    appMap: jsonAppMap(appMap),
  }),
  platform: 'android',
  noShotRules: [{ match: 'investment flow', requires: 'backend:investments' }],
  classify: () => NO_NAMESPACE,
  variant: variantOf(null),
  invalid: () => null,
  ...overrides,
});

export const emitter = maestroYamlEmitter({
  selectors: defaultSelectorStrategy(),
  fixtureScript: 'fixtures/run.js',
  fixtureFlows: {},
  namespaces: null,
  storyScript: null,
});

/** The fixture stories imported into /s and resolved against the fixture library. */
export const resolvedFixtures = async (fs: MemoryFileSystem) => {
  await writeImportedStories(fs, '/s');
  const stories = await readStories({ fs, features: gherkinParser() }, '/s');
  return { stories, outcomes: await resolvePlans(fixtureResolveDeps(), stories) };
};

export const CLI_DIR = '/repo/user-stories';
export const CLI_CONFIG = `${CLI_DIR}/c.mts`;
const DIR = CLI_DIR;
const CONFIG = CLI_CONFIG;
const STEPS = `${DIR}/adapter/steps`;

/**
 * A CLI runtime over the imported fixture stories, with the fixture step library, strings and
 * app map; the contract section takes `contract` on top, and `runner` answers programs.
 */
export const contractRuntime = async (
  contract: Record<string, unknown> = {},
  runner?: ProcessRunner,
) => {
  const fs = memoryFileSystem({
    [`${STEPS}/navigation.mts`]: '',
    [`${STEPS}/assertions.mts`]: '',
    [`${STEPS}/navigation.test.mts`]: '',
    [`${STEPS}/README.md`]: '',
    // A proposal is not part of the library until accepted, so it is never loaded.
    [`${STEPS}/proposed/llm-1.mts`]: '',
  });
  const entries = await writeImportedStories(fs, DIR);
  const runtime = fakeRuntime({
    fs,
    ...(runner === undefined ? {} : { runner }),
    modules: {
      [CONFIG]: {
        source: { repo: 'o/r', path: 'docs' },
        contract: { flows: '../flows', strings: 'strings.mts', appMap: 'app-map.mts', ...contract },
      },
      [`${STEPS}/navigation.mts`]: navigation,
      [`${STEPS}/assertions.mts`]: assertions,
      [`${DIR}/strings.mts`]: strings,
      [`${DIR}/app-map.mts`]: appMap,
    },
  });
  return { runtime, entries };
};
