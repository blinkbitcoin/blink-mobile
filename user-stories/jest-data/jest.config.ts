import { resolve } from 'node:path';
import { storyJestConfig } from '@blinkbitcoin/story-contract/runtime/jest';
import base from '../../jest.config.ts';

/** The app's stories on story-contract's virtual phone, as Android and as iPhone. */
export default storyJestConfig(base, {
  rootDir: resolve(import.meta.dirname, '../..'),
  stories: 'user-stories/jest-data/stories',
  setupFiles: [resolve(import.meta.dirname, 'app/setup.ts')],
  alsoTransform: [
    'react-native-fingerprint-scanner',
    'react-native-url-polyfill',
    'uniffi-bindgen-react-native',
  ],
});
