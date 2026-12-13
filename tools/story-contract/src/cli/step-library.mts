import { i18nStringCatalog, openStringCatalog } from '../adapters/i18n-string-catalog.mts';
import { emptyAppMap, jsonAppMap } from '../adapters/json-app-map.mts';
import { type Declined, NO_DECLINED, parseDeclined } from '../domain/declined.mts';
import { fail } from '../domain/errors.mts';
import { type FixtureCatalog, parseFixtureCatalog } from '../domain/fixture-catalog.mts';
import { type StepDefinition, stepDefinitionsOf } from '../domain/step-definition.mts';
import { toText } from '../domain/text.mts';
import type { AppMap } from '../ports/app-map.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { loadDefault } from './config.mts';
import type { Runtime } from './runtime.mts';

const STEP_MODULE = /\.(?:mts|ts|mjs|js)$/;
const TEST_MODULE = /\.(?:test|spec)\./;

/** A module directly in the directory: subdirectories (`proposed/`) are not the library. */
const isStepModule = (file: string): boolean =>
  !file.includes('/') && STEP_MODULE.test(file) && !TEST_MODULE.test(file);

/**
 * Every step module directly in the directory (tests and subdirectories aside, so proposals
 * under `proposed/` stay out), in name order, as one list of steps.
 */
export const loadStepLibrary = async (
  runtime: Runtime,
  directory: string,
): Promise<StepDefinition[]> => {
  const files = (await runtime.fs.list(directory)).filter(isStepModule);
  if (files.length === 0) fail('invalid-step-library', `${directory} has no step modules`);
  const exported = await Promise.all(
    files.map((file) => loadDefault(runtime, `${directory}/${file}`)),
  );
  return files.flatMap((file, index) => stepDefinitionsOf(file, exported[index]));
};

/** The app's strings from the configured module, or a catalog that has every text. */
export const loadStringCatalog = async (
  runtime: Runtime,
  file: string | null,
): Promise<StringCatalog> =>
  file === null ? openStringCatalog() : i18nStringCatalog(await loadDefault(runtime, file));

/** The app map from the configured module, or one with no screens. */
export const loadAppMap = async (runtime: Runtime, file: string | null): Promise<AppMap> =>
  file === null ? emptyAppMap() : jsonAppMap(await loadDefault(runtime, file));

/** What the consumer's fixtures make, from the configured catalog module; null for none. */
export const loadFixtureCatalog = async (
  runtime: Runtime,
  file: string | null,
): Promise<FixtureCatalog | null> =>
  file === null ? null : parseFixtureCatalog(await loadDefault(runtime, file), file);

/** The patterns a reviewer declined, from the configured JSON file; none without one. */
export const loadDeclined = async (runtime: Runtime, file: string | null): Promise<Declined> => {
  const bytes = file === null ? null : await runtime.fs.read(file);
  return bytes === null ? NO_DECLINED : parseDeclined(JSON.parse(toText(bytes)), String(file));
};
