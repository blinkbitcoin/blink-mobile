import type { Config } from 'jest';

// Jest only defaults NODE_ENV to "test" when it is unset, so a shell that
// exports NODE_ENV=development leaks into the run. react-native-gesture-handler
// keys its dev-only "must be used as a descendant of GestureHandlerRootView"
// guard off NODE_ENV, which makes screen tests throw on such machines while
// passing in CI. Pin it here, before any transform or module load happens.
process.env.NODE_ENV = 'test';

const config: Config = {
  preset: '@react-native/jest-preset',
  // Some suites leave timers or handles behind; exit when the run is done (was --forceExit
  // on the command line, so the package scripts match the shared ones).
  forceExit: true,
  // json-summary feeds check-coverage-empty (a file with no statements reads as 0%).
  coverageReporters: ['clover', 'json', 'json-summary', 'lcov', 'text'],
  setupFiles: [
    './node_modules/@react-native/jest-preset/jest/setup.js',
    './node_modules/react-native-gesture-handler/jestSetup.js',
    // Tests render screens on their own, without the GestureHandlerRootView app.tsx
    // wraps the app in; gesture-handler 3 would otherwise throw for every
    // GestureDetector, including the ones inside its ScrollView and FlatList.
    './node_modules/react-native-gesture-handler/jest-setup/disableRootViewCheck.js',
  ],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts', '<rootDir>/jest.setup-after-env.ts'],
  // Stopgap against CPU-starved CI runners pushing borderline tests past the
  // 5s default (issue #3815). Genuine hangs are fixed at the source; this only
  // absorbs slow-runner tails without letting real hangs sit for a minute.
  testTimeout: 20000,
  transform: {
    // The price chart and its library run on Reanimated worklets, whose Babel plugin swc does
    // not have, so the real chart can only run under test when Babel compiles them.
    '/(node_modules/victory-native/src|components/price-history)/.*(?<!\\.spec)\\.tsx?$':
      'babel-jest',
    // swc strips the types and compiles to CommonJS without loading TypeScript, so the
    // tests do not depend on TypeScript's JavaScript API (which TypeScript 7 no longer
    // ships). Type errors are `pnpm check:types`'s job.
    '\\.(ts|tsx)$': [
      '@swc/jest',
      {
        jsc: {
          parser: { syntax: 'typescript', tsx: true },
          transform: { react: { runtime: 'automatic' } },
        },
        module: { type: 'commonjs' },
      },
    ],
    '\\.js$': 'babel-jest',
    '^.+\\.svg$': 'jest-transform-stub',
  },
  // A test sits beside the module it tests (app/x.spec.ts for app/x.ts); __tests__/ keeps
  // the shared helpers and the few tests of no single module.
  testRegex: '/(app|__tests__)/.*\\.(test|spec)\\.(ts|tsx|js)$',
  // Other checkouts inside this one: shared-workflows, which CI checks out
  // into .workflows/, and local git worktrees under .claude/worktrees/.
  // Without this Jest collects their tests too. vendor/ holds the MeaWallet SDK where
  // scripts/install-meawallet-mpp.sh installed it: a package of its own, not app code.
  // user-stories/ has Jest tests on configurations of their own (user-stories/jest-data).
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/\\.workflows/',
    '<rootDir>/\\.claude/',
    '<rootDir>/vendor/',
    '<rootDir>/user-stories/',
  ],
  modulePathIgnorePatterns: [
    '<rootDir>/\\.workflows/',
    '<rootDir>/\\.claude/',
    '<rootDir>/vendor/',
  ],
  coveragePathIgnorePatterns: ['/node_modules/', '<rootDir>/\\.workflows/', '<rootDir>/\\.claude/'],
  // Every app module counts, loaded by a test or not, so an untested file reports 0% instead
  // of going missing. The same scope app-tooling.json gives check-test-siblings.
  collectCoverageFrom: [
    'app/**/*.{ts,tsx}',
    '!app/graphql/generated.*',
    '!app/graphql/generated-schema.ts',
    '!app/i18n/i18n-*',
    '!app/i18n/raw-i18n/**',
    '!app/**/index.ts',
    '!app/**/__mocks__/**',
    '!**/*.d.ts',
    '!**/types.ts',
    '!**/*.types.ts',
    '!**/*.props.ts',
    '!**/*.spec.{ts,tsx}',
  ],
  // The floor: 95% on every measure, over the whole app.
  coverageThreshold: {
    global: { lines: 95, branches: 95, functions: 95, statements: 95 },
    // The self-custodial wallet holds users' funds: every file in it stays fully covered,
    // so a gap cannot hide under the global average. Code no test can reach carries an
    // `istanbul ignore` with its reason (docs/CI_MIGRATION_QA.md, "Code no test can reach").
    './app/self-custodial/**/*.{ts,tsx}': {
      lines: 100,
      branches: 100,
      functions: 100,
      statements: 100,
    },
    './app/screens/self-custodial/**/*.{ts,tsx}': {
      lines: 100,
      branches: 100,
      functions: 100,
      statements: 100,
    },
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  rootDir: '.',
  // Reanimated 4.7+ ships the resolver Jest needs (it wraps react-native-worklets'):
  // both libraries' web variants under Jest, where their native ones cannot run.
  resolver: './node_modules/react-native-reanimated/jest/resolver.js',
  moduleNameMapper: {
    '^@app/(.*)$': ['<rootDir>app/$1'],
    '^@mocks/(.*)$': ['<rootDir>__mocks__/$1'],
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native' +
      '|@react-native-community' +
      '|@react-native-firebase' +
      '|@react-native-firebase/auth' +
      '|@react-native' +
      // async-storage 3 ships its Jest mock as an ES module only
      '|@react-native-async-storage' +
      '|@react-navigation' +
      '|react-native-animatable' +
      '|react-native-secure-key-store' +
      '|react-native-country-picker-modal' +
      '|react-native-error-boundary' +
      '|react-native-extended-stylesheet' +
      '|react-native-haptic-feedback' +
      '|react-native-modal' +
      '|react-native-phone-number-input' +
      '|react-native-ratings' +
      '|react-native-reanimated' +
      // reanimated-carousel 5 resolves to its TypeScript source under the react-native condition
      '|react-native-reanimated-carousel' +
      // gesture-handler 3.x ships ES modules only
      '|react-native-gesture-handler' +
      '|react-native-worklets' +
      '|react-native-linear-gradient' +
      '|react-native-root-siblings' +
      '|react-native-screens' +
      '|react-native-size-matters' +
      '|react-native-splash-screen' +
      '|react-native-toast-message' +
      '|react-native-vector-icons' +
      '|react-navigation-tabs' +
      '|@rn-vui' +
      '|rn-qr-generator' +
      '|react-native-image-crop-picker' +
      '|react-native-currency-picker' +
      '|react-native-status-bar-height' +
      '|react-native-auto-height-image' +
      '|react-native-nfc-manager' +
      '|uuid' +
      '|@formatjs' +
      '|react-native-inappbrowser-reborn' +
      // supercluster (and its kdbush dependency) ship ESM only; Metro handles
      // that, Jest needs them transformed.
      '|supercluster' +
      '|kdbush' +
      // victory-native resolves to its TypeScript source, and its d3 dependencies are ESM only
      '|victory-native' +
      '|d3-[a-z-]+' +
      '|internmap' +
      ')/)',
  ],
};

export default config;
