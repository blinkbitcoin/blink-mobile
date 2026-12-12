import { createRequire } from 'node:module';
import path from 'node:path';

import { getDefaultConfig, type MetroConfig, mergeConfig } from '@react-native/metro-config';

import { meawalletMppModules } from './scripts/meawallet-mpp.mts';

const projectRoot = import.meta.dirname;
const require = createRequire(import.meta.url);

const defaultConfig = getDefaultConfig(projectRoot);
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const { assetExts, sourceExts } = defaultConfig.resolver;

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 */
const config: MetroConfig = {
  transformer: {
    babelTransformerPath: require.resolve('react-native-svg-transformer'),
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        // Enable inline requires for improved startup performance
        // This lazy-loads modules only when they're actually used,
        // reducing the initial JavaScript bundle parse time.
        // Expected impact: 0.5-1s faster startup on Android
        // See: https://reactnative.dev/docs/performance#inline-requires
        inlineRequires: true,
      },
    }),
  },
  resolver: {
    assetExts: assetExts.filter((ext) => ext !== 'svg'),
    sourceExts: [...sourceExts, 'svg', 'cjs', 'json'],

    // unclear those 2 below are needed
    extraNodeModules: {
      stream: path.resolve(projectRoot, 'node_modules/readable-stream'),
      zlib: path.resolve(projectRoot, 'node_modules/browserify-zlib'),
      /** The MeaWallet SDK is vendored outside node_modules, see scripts/meawallet-mpp.mts.
       *  Without it the app's optional require of the package fails and no wallet is offered. */
      ...meawalletMppModules(),
    },

    resolverMainFields: ['sbmodern', 'react-native', 'browser', 'main'],

    // Other checkouts inside this one: shared-workflows (CI's .workflows/) and
    // local git worktrees (.claude/). Metro must not watch or resolve into them.
    // All of .claude/ is blocked, not just .claude/worktrees/: nothing there is app
    // code, and agents rewrite its other files (plans, notes) constantly.
    blockList: [
      ...([] as RegExp[]).concat(defaultConfig.resolver?.blockList ?? []),
      new RegExp(`^${escapeRegExp(path.join(projectRoot, '.workflows'))}/.*`),
      new RegExp(`^${escapeRegExp(path.join(projectRoot, '.claude'))}/.*`),
      // The story-contract library (its own package and node_modules) and the stories it
      // imports: no app code, see tools/story-contract/README.md.
      new RegExp(`^${escapeRegExp(path.join(projectRoot, 'tools/story-contract'))}/.*`),
      new RegExp(`^${escapeRegExp(path.join(projectRoot, 'user-stories'))}/.*`),
    ],
  },
};

const merged = mergeConfig(defaultConfig, config);

/**
 * E2E coverage of the user stories (tools/story-contract/docs/coverage.md), only when Metro
 * runs with STORY_COVERAGE=1: the app's files are instrumented and the app sends its counters
 * to the story fixture service, which the emulator reaches on the host at 10.0.2.2: four
 * ports above this checkout's base, as `pnpm stories:fixtures` listens, else the service's
 * default port; STORY_COVERAGE_URL overrides it. No other bundle has any of it.
 */
const storyCoverageUrl = (): string => {
  const base = process.env.APP_PORT_BASE;
  const port = base === undefined ? 4010 : Number(base) + 4;
  return process.env.STORY_COVERAGE_URL ?? `http://10.0.2.2:${port}`;
};

/** The library's Metro helper: loaded for a coverage run only, and typed here alone. */
type WithStoryCoverage = <Config extends MetroConfig>(
  config: Config,
  options: { config: unknown; configDir: string; url: string; main: string },
) => Config;

const withStoryCoverage = <Config extends MetroConfig>(config: Config): Config => {
  const library = require('./tools/story-contract/src/runtime/metro.mts') as {
    withStoryCoverage: WithStoryCoverage;
  };
  const stories = require('./user-stories/story-contract.config.mts') as { default: unknown };
  return library.withStoryCoverage(config, {
    config: stories.default,
    configDir: path.join(projectRoot, 'user-stories'),
    url: storyCoverageUrl(),
    main: path.join(projectRoot, 'index.tsx'),
  });
};

export default process.env.STORY_COVERAGE === '1' ? withStoryCoverage(merged) : merged;
