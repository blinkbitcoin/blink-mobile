import type { Config } from 'jest';
import stories from './jest.config.ts';

/**
 * The Jest data adapter's own tests: that the driver, the virtual phone and the app's part of
 * them do what the stories take for granted, and above all that they fail when they should.
 * They need no backend and no network. As the stories do, every test runs as either phone, so
 * a branch only one of them takes counts as covered once.
 *
 * `make check-stories-data-adapter` runs them. The generator (compile/) is Node code and has
 * node:test tests of its own, in the same target.
 */
// Many of these tests wait for something that never comes, to see the driver say so. A story
// gives the app 15 seconds and more; here it is known beforehand, so half a second will do.
process.env.STORY_WAIT_CAP_MS ??= '500';
// And one that hangs says so within a minute: the longest, which loads the whole app, takes half.
process.env.STORY_TEST_TIMEOUT_MS ??= '60000';

const config: Config = {
  rootDir: stories.rootDir,
  forceExit: true,
  projects: (stories.projects as Config[]).map((project) => ({
    ...project,
    testRegex: '/user-stories/jest-data/(driver|phone|app)/.*\\.test\\.tsx?$',
  })),
  collectCoverage: true,
  coverageDirectory: 'user-stories/.cache/coverage-jest-data',
  coverageReporters: ['text', 'json'],
  collectCoverageFrom: [
    'user-stories/jest-data/{driver,phone,app}/**/*.{ts,tsx,cjs}',
    '!**/*.test.{ts,tsx}',
    '!user-stories/jest-data/driver/test-app.tsx',
    // Only which library gets which stand-in. Jest never measures a file it sets tests up with;
    // setup.test.ts holds it instead.
    '!user-stories/jest-data/phone/setup.ts',
  ],
  coverageThreshold: { global: { lines: 100, branches: 100, functions: 100, statements: 100 } },
};

export default config;
