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

export default mergeConfig(defaultConfig, config);
