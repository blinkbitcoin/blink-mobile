import path from 'node:path';
import { type ImportConfig, parseImportConfig } from '../domain/config.mts';
import { fail } from '../domain/errors.mts';
import type { Runtime } from './runtime.mts';

export type LoadedConfig = { readonly config: ImportConfig; readonly outputDir: string };

const load = async (runtime: Runtime, file: string): Promise<unknown> => {
  try {
    return ((await runtime.loadModule(file)) as { default?: unknown }).default;
  } catch (error) {
    return fail('config', `cannot load ${file}: ${(error as Error).message}`);
  }
};

/** Loads the consumer's config module; its output directory is relative to the module. */
export const loadConfig = async (runtime: Runtime, configPath: string): Promise<LoadedConfig> => {
  const file = path.resolve(runtime.cwd, configPath);
  const config = parseImportConfig(await load(runtime, file));
  return { config, outputDir: path.resolve(path.dirname(file), config.outputDir) };
};
