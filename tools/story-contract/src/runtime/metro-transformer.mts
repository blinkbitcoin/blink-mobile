import { createRequire } from 'node:module';
import path from 'node:path';
import { fail } from '../domain/errors.mts';
import { scopeMatcher } from '../domain/glob.mts';
import { SETTINGS_ENV, type TransformerSettings } from './metro.mts';

/*
 * The Babel transformer of a coverage run (`withStoryCoverage`). Every file goes to the
 * consumer's own transformer first; a file coverage counts is then instrumented by istanbul,
 * over the syntax tree that transformer gave back. After, not before: by then the worklets
 * plugin (Reanimated) has turned each worklet's body into text the UI thread runs, so no
 * counter lands in a worklet, where it would be a call the UI thread cannot make; the rest of
 * the tree keeps the source's own lines and columns. The coverage module gets the URL it
 * sends to, and the app's entry module requires it first. The counters are kept on
 * `globalThis` (Hermes evaluates no code from text, which istanbul's default lookup does),
 * and the cache key holds the settings, so a coverage bundle never reuses a plain transform.
 */

export type TransformArgs = {
  readonly filename: string;
  readonly src: string;
  readonly options: { readonly projectRoot: string };
  readonly plugins?: readonly unknown[];
};

/** What a Babel transformer answers: the file's syntax tree, and more Metro keeps. */
export type Transformed = { readonly ast?: unknown } & Readonly<Record<string, unknown>>;

export type Upstream = {
  transform(args: TransformArgs): Transformed | Promise<Transformed>;
  getCacheKey?(): string;
};

/** The part of `@babel/core` the instrumentation runs on. */
export type Babel = {
  transformFromAstSync(
    ast: unknown,
    code: string,
    options: Readonly<Record<string, unknown>>,
  ): { readonly ast?: unknown } | null;
};

/** What the coverage module says in place of the URL. */
export const URL_PLACEHOLDER = "'__STORY_COVERAGE_URL__'";

const istanbulOptions = (root: string, file: string) => ({
  cwd: root,
  include: ['**'],
  exclude: [],
  excludeNodeModules: false,
  extension: [path.extname(file)],
  coverageGlobalScope: 'globalThis',
  coverageGlobalScopeFunc: false,
  useInlineSourceMaps: false,
});

type Tools = { readonly upstream: Upstream; readonly istanbul: unknown; readonly babel: Babel };

/** The source as the consumer's transformer gets it: the URL written in, the require added. */
const sourceOf = (settings: TransformerSettings, file: string, src: string): string => {
  if (file === settings.entry) return src.replace(URL_PLACEHOLDER, JSON.stringify(settings.url));
  return file === settings.main ? `require(${JSON.stringify(settings.entry)});\n${src}` : src;
};

export const coverageTransformer = (settings: TransformerSettings, tools: Tools) => {
  const inScope = scopeMatcher(settings);
  const counts = (file: string): boolean => {
    const relative = path.relative(settings.root, file).split(path.sep).join('/');
    return !relative.startsWith('../') && inScope(relative);
  };
  const instrument = (result: Transformed, file: string, src: string): Transformed => {
    const output = tools.babel.transformFromAstSync(result.ast, src, {
      filename: file,
      cwd: settings.root,
      babelrc: false,
      configFile: false,
      ast: true,
      code: false,
      cloneInputAst: false,
      plugins: [[tools.istanbul, istanbulOptions(settings.root, file)]],
    });
    return output?.ast === undefined ? result : { ...result, ast: output.ast };
  };
  return {
    transform: async (args: TransformArgs): Promise<Transformed> => {
      const file = path.resolve(args.options.projectRoot, args.filename);
      const src = sourceOf(settings, file, args.src);
      const result = await tools.upstream.transform({ ...args, src });
      return counts(file) && result.ast !== undefined ? instrument(result, file, src) : result;
    },
    getCacheKey: () =>
      [tools.upstream.getCacheKey?.() ?? '', 'story-coverage', JSON.stringify(settings)].join('\n'),
  };
};

/** The settings `withStoryCoverage` put in the environment. */
export const settingsFrom = (value: string | undefined): TransformerSettings =>
  value === undefined
    ? fail('config', `${SETTINGS_ENV} is not set: use this transformer through withStoryCoverage`)
    : (JSON.parse(value) as TransformerSettings);

const require = createRequire(import.meta.url);
const settings = settingsFrom(process.env[SETTINGS_ENV]);
const transformer = coverageTransformer(settings, {
  upstream: require(settings.upstream) as Upstream,
  istanbul: (require('babel-plugin-istanbul') as { default: unknown }).default,
  babel: require('@babel/core') as Babel,
});

/** What Metro calls. */
export const { transform, getCacheKey } = transformer;
