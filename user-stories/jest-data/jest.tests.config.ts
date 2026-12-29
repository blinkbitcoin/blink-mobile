import type { Config } from 'jest';
import stories from './jest.config.ts';

/**
 * The tests of Blink's part of the Jest stories (app/): that what stands in for GeeTest, the
 * wallet library and Blink's servers does what a story takes for granted, and fails when it
 * should. They need no backend and no network. As the stories do, every test runs as either
 * phone. The virtual phone and its driver have tests of their own, in story-contract.
 *
 * `make check-stories-data-adapter` runs them.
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
    testRegex: '/user-stories/jest-data/app/.*\\.test\\.tsx?$',
  })),
  collectCoverage: true,
  coverageDirectory: 'user-stories/.cache/coverage-jest-data',
  coverageReporters: ['text', 'json'],
  collectCoverageFrom: [
    'user-stories/jest-data/app/**/*.ts',
    '!**/*.test.ts',
    // Only which library gets which stand-in. Jest never measures a file it sets tests up with.
    '!user-stories/jest-data/app/setup.ts',
  ],
  coverageThreshold: { global: { lines: 100, branches: 100, functions: 100, statements: 100 } },
};

export default config;
