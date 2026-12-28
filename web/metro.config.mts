// The app's own Metro configuration turned to platform "web". What stands in for what is in
// stand-ins.mts.
import path from 'node:path';
import type { MetroConfig } from '@react-native/metro-config';
import app from '../metro.config.ts';
import { standInFor } from './stand-ins.mts';

const here = import.meta.dirname;
const root = path.dirname(here);

const base = app as MetroConfig;

export default {
  ...base,
  projectRoot: root,
  watchFolders: [root],
  transformerPath: path.join(here, 'worker.cjs'),
  transformer: { ...base.transformer, assetRegistryPath: 'react-native-web/asset-registry' },
  // React Native's polyfills and its start-up module are for its own engine.
  serializer: {
    ...base.serializer,
    getModulesRunBeforeMainModule: () => [],
    getPolyfills: () => [],
  },
  resolver: {
    ...base.resolver,
    useWatchman: false,
    platforms: ['web', 'android', 'ios'],
    resolverMainFields: ['browser', 'module', 'main'],
    unstable_conditionNames: [],
    unstable_conditionsByPlatform: { web: ['browser'] },
    resolveRequest: (context, name, platform) => {
      // Metro puts `.native.js` above plain `.js` for every platform; a browser is not native.
      const web = { ...context, preferNativePlatform: false };
      const filePath = standInFor(name, context.originModulePath);
      if (filePath !== null) return { type: 'sourceFile', filePath };
      const asset = name.startsWith('react-native/') && /AssetRegistry|asset-registry/i.test(name);
      return web.resolveRequest(web, asset ? 'react-native-web/asset-registry' : name, platform);
    },
  },
} satisfies MetroConfig;
