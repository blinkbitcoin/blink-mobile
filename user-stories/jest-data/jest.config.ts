import { totalmem } from 'node:os';
import { resolve } from 'node:path';
import { storyJestConfig } from '@blinkbitcoin/story-contract/runtime/jest';
import base from '../../jest.config.ts';

/** The app's stories on story-contract's virtual phone, as Android and as iPhone. */
const config = storyJestConfig(base, {
  rootDir: resolve(import.meta.dirname, '../..'),
  stories: 'user-stories/jest-data/stories',
  setupFiles: [resolve(import.meta.dirname, 'app/setup.ts')],
  alsoTransform: [
    'react-native-fingerprint-scanner',
    'react-native-url-polyfill',
    'uniffi-bindgen-react-native',
  ],
});

/** A story mostly waits, on the backend and on the app's own animations, so a machine plays more
 *  of them at once than it has cores. Memory is what ends: about 2 GB a worker, and 4 for the
 *  backend and the system. More than 8 at once is untried against one backend. */
const AT_ONCE = Math.max(1, Math.min(8, Math.round((totalmem() / 1024 ** 3 - 4) / 2)));

export default {
  ...config,
  maxWorkers: AT_ONCE,
  // Each story leaves about 100 MB behind in its worker, which Jest otherwise keeps for the whole
  // run. One past this size is replaced between two stories.
  workerIdleMemoryLimit: '1500MB',
};
