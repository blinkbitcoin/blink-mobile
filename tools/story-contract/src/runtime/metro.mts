import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCoverageConfig } from '../domain/coverage-config.mts';
import { fail } from '../domain/errors.mts';
import { escapeRegex } from '../domain/text.mts';

/*
 * E2E coverage in a consumer's Metro config, for coverage runs only: the consumer calls
 * `withStoryCoverage` when STORY_COVERAGE=1 and leaves its config as it is otherwise, so no
 * other bundle carries any of it. It makes three changes:
 *
 * - the Babel transformer is the library's, which instruments the files `contract.coverage`
 *   counts with istanbul, then hands every file to the consumer's own transformer;
 * - the app's entry module requires the library's coverage module first: it sends the
 *   counters to the fixture service while the app runs (the transformer adds the require;
 *   React Native's CLI sets the modules run before the main one itself, ignoring a config's);
 * - that module's folder is let past a block list that keeps the library out of the bundle.
 *
 * Metro's transform workers are separate processes, so the transformer's settings go to
 * them in the environment, as STORY_COVERAGE_TRANSFORMER.
 */

export type StoryCoverageOptions = {
  /** The consumer's story-contract config, as its module exports it. */
  readonly config: unknown;
  /** The config module's directory, which its paths start from. */
  readonly configDir: string;
  /** Where the app sends its coverage: the fixture service, as the device reaches it. */
  readonly url: string;
  /** The app's entry module (`index.tsx`), absolute: it requires the coverage module first. */
  readonly main: string;
};

/** What the transformer is told: `metro-transformer.mts`. */
export type TransformerSettings = {
  /** The consumer's own Babel transformer, which every file goes on to. */
  readonly upstream: string;
  readonly root: string;
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  readonly url: string;
  /** The coverage module, into which the transformer writes the URL. */
  readonly entry: string;
  /** The app's entry module, which the transformer has require the coverage module first. */
  readonly main: string;
};

export const SETTINGS_ENV = 'STORY_COVERAGE_TRANSFORMER';

/** The parts of a Metro config this touches. */
type MetroConfig = {
  readonly transformer?: { readonly babelTransformerPath?: string };
  readonly resolver?: { readonly blockList?: RegExp | readonly RegExp[] };
};

const RUNTIME = fileURLToPath(new URL('../../runtime/', import.meta.url));
export const COVERAGE_ENTRY = path.join(RUNTIME, 'coverage-entry.cjs');
export const COVERAGE_TRANSFORMER = fileURLToPath(
  new URL('./metro-transformer.mts', import.meta.url),
);

/** A block-list pattern that would block the coverage module, made to let its folder past. */
const letPast = (pattern: RegExp): RegExp =>
  pattern.test(COVERAGE_ENTRY)
    ? new RegExp(`(?!${escapeRegex(RUNTIME)})(?:${pattern.source})`, pattern.flags)
    : pattern;

const blockListOf = (config: MetroConfig): RegExp[] => {
  const blockList = config.resolver?.blockList ?? [];
  return (Array.isArray(blockList) ? blockList : [blockList]).map(letPast);
};

const settingsOf = (config: MetroConfig, options: StoryCoverageOptions): TransformerSettings => {
  const { contract } = (options.config ?? {}) as { contract?: { coverage?: unknown } };
  const coverage =
    parseCoverageConfig(contract?.coverage) ??
    fail('config', 'STORY_COVERAGE=1 needs contract.coverage');
  return {
    upstream:
      config.transformer?.babelTransformerPath ??
      fail('config', 'STORY_COVERAGE=1 needs the Metro config to name its babelTransformerPath'),
    root: path.resolve(options.configDir, coverage.root),
    include: coverage.include,
    exclude: coverage.exclude,
    url: options.url,
    entry: COVERAGE_ENTRY,
    main: options.main,
  };
};

/** The consumer's config, with what a coverage run changes. */
export type WithStoryCoverage<Config extends MetroConfig> = Config & {
  readonly transformer: NonNullable<Config['transformer']> & { babelTransformerPath: string };
  readonly resolver: NonNullable<Config['resolver']> & { readonly blockList: RegExp[] };
};

export const withStoryCoverage = <Config extends MetroConfig>(
  config: Config,
  options: StoryCoverageOptions,
): WithStoryCoverage<Config> => {
  process.env[SETTINGS_ENV] = JSON.stringify(settingsOf(config, options));
  return {
    ...config,
    transformer: { ...config.transformer, babelTransformerPath: COVERAGE_TRANSFORMER },
    resolver: { ...config.resolver, blockList: blockListOf(config) },
  };
};
