import { resolve } from 'node:path';
import type { Config } from 'jest';
import base from '../../jest.config.ts';

const alsoTransformed = [
  'react-native-fingerprint-scanner',
  'react-native-url-polyfill',
  'uniffi-bindgen-react-native',
];
const [ignore = ''] = base.transformIgnorePatterns ?? [];
const repository = resolve(import.meta.dirname, '../..');

// What the screen tests' configuration says about a whole run, not about one project.
const {
  collectCoverage: _collectCoverage,
  collectCoverageFrom: _collectCoverageFrom,
  coverageDirectory: _coverageDirectory,
  coverageReporters: _coverageReporters,
  coverageThreshold: _coverageThreshold,
  coverageProvider: _coverageProvider,
  forceExit: _forceExit,
  reporters: _reporters,
  testTimeout: _testTimeout,
  verbose: _verbose,
  testPathIgnorePatterns = [],
  ...perProject
} = base;

/**
 * Every story runs twice: as the app is on an Android phone and as it is on an iPhone. The
 * platform decides which of the app's .android and .ios files load, what Platform.OS says,
 * and how the virtual phone behaves (the back key, what clearing the app's data keeps).
 */
const onPlatform = (platform: 'android' | 'ios'): Config => ({
  ...perProject,
  displayName: platform,
  rootDir: repository,
  testRegex: '/user-stories/jest-data/.*\\.story\\.spec\\.tsx$',
  // The screen tests leave this directory out; here it is all there is.
  testPathIgnorePatterns: testPathIgnorePatterns.filter((path) => !path.includes('user-stories')),
  haste: { defaultPlatform: platform, platforms: ['android', 'ios', 'native'] },
  setupFilesAfterEnv: [
    ...(base.setupFilesAfterEnv ?? []),
    '<rootDir>/user-stories/jest-data/phone/setup.ts',
  ],
  moduleNameMapper: {
    ...base.moduleNameMapper,
    // What Metro loads on a phone: the fetch the app itself has. Jest would take the Node build,
    // which goes to the network by itself, round the virtual phone's.
    '^cross-fetch$': '<rootDir>/node_modules/cross-fetch/dist/react-native-ponyfill.js',
  },
  transform: {
    ...base.transform,
    // The app's own Babel configuration, as Metro builds it for a phone: the screen tests'
    // faster compiler leaves out the plugins animations need. Metro itself, not Babel, turns
    // an `import()` into a module loaded on demand: that part is the plugin's.
    '\\.(ts|tsx)$': [
      'babel-jest',
      { plugins: [resolve(import.meta.dirname, 'phone/import-transform.cjs')] },
    ],
    // The adapter's own modules the phone shares with the fixture service (the network's
    // fault rules), which are .mts: the app's Babel configuration reads TypeScript by a file's
    // ending, and knows .ts and .tsx.
    '\\.mts$': ['babel-jest', { presets: [['@babel/preset-typescript', { allExtensions: true }]] }],
    '^.+\\.svg$': '<rootDir>/user-stories/jest-data/phone/svg-transform.cjs',
  },
  transformIgnorePatterns: [
    ignore.replace('(react-native', `(${alsoTransformed.join('|')}|react-native`),
  ],
});

const config: Config = {
  rootDir: repository,
  collectCoverage: false,
  forceExit: true,
  projects: [onPlatform('android'), onPlatform('ios')],
};

export default config;
