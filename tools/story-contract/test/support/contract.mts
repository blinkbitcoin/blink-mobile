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
import appMap from '../fixtures/contract/app-map.mts';
import assertions from '../fixtures/contract/steps/assertions.mts';
import navigation from '../fixtures/contract/steps/navigation.mts';
import strings from '../fixtures/contract/strings.mts';
import { planDeps } from './deps.mts';
import { fixtureSnapshot, type MemoryFileSystem } from './fakes.mts';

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
  ...overrides,
});

export const emitter = maestroYamlEmitter({
  selectors: defaultSelectorStrategy(),
  fixtureScript: 'fixtures/run.js',
  fixtureFlows: {},
  namespaces: null,
});

/** The fixture stories imported into /s and resolved against the fixture library. */
export const resolvedFixtures = async (fs: MemoryFileSystem) => {
  await writeImportedStories(fs, '/s');
  const stories = await readStories({ fs, features: gherkinParser() }, '/s');
  return { stories, outcomes: await resolvePlans(fixtureResolveDeps(), stories) };
};
