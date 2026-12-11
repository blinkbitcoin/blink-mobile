import { i18nStringCatalog, openStringCatalog } from '../adapters/i18n-string-catalog.mts';
import { fail } from '../domain/errors.mts';
import { type StepDefinition, stepDefinitionsOf } from '../domain/step-definition.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { loadDefault } from './config.mts';
import type { Runtime } from './runtime.mts';

const STEP_MODULE = /\.(?:mts|ts|mjs|js)$/;
const TEST_MODULE = /\.(?:test|spec)\./;

const isStepModule = (file: string): boolean => STEP_MODULE.test(file) && !TEST_MODULE.test(file);

/** Every step module in the directory (tests aside), in name order, as one list of steps. */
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
