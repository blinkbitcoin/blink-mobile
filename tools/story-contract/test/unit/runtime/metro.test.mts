import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  COVERAGE_ENTRY,
  COVERAGE_TRANSFORMER,
  SETTINGS_ENV,
  withStoryCoverage,
} from '../../../src/runtime/metro.mts';

const LIBRARY = COVERAGE_ENTRY.replace(/runtime\/coverage-entry\.cjs$/, '');

const STORY_CONFIG = {
  contract: {
    coverage: { root: '..', include: ['app/**/*.ts'], storyScript: 's.js' },
  },
};

const METRO = {
  projectRoot: '/repo',
  transformer: { babelTransformerPath: '/repo/node_modules/svg/index.js', other: 1 },
  resolver: {
    blockList: [/^\/repo\/\.claude\/.*/, new RegExp(`^${LIBRARY.replaceAll('/', '\\/')}.*`)],
  },
};

const fails = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError && error.message.includes(fragment);

const options = {
  config: STORY_CONFIG,
  configDir: '/repo/user-stories',
  url: 'http://h:1',
  main: '/repo/index.tsx',
};

describe('withStoryCoverage', () => {
  it('swaps in the coverage transformer and tells it the consumer’s, the scope and the URL', () => {
    const config = withStoryCoverage(METRO, options);
    assert.equal(config.projectRoot, '/repo');
    assert.deepEqual(config.transformer, {
      babelTransformerPath: COVERAGE_TRANSFORMER,
      other: 1,
    });
    assert.deepEqual(JSON.parse(process.env[SETTINGS_ENV] ?? ''), {
      upstream: '/repo/node_modules/svg/index.js',
      root: '/repo',
      include: ['app/**/*.ts'],
      exclude: [],
      url: 'http://h:1',
      entry: COVERAGE_ENTRY,
      main: '/repo/index.tsx',
    });
  });

  it('leaves an empty block list empty', () => {
    const bare = withStoryCoverage({ transformer: { babelTransformerPath: '/t.js' } }, options);
    assert.deepEqual(bare.resolver.blockList, []);
  });

  it('lets the coverage module past a block list that keeps the library out, and nothing more', () => {
    const [claude, library] = withStoryCoverage(METRO, options).resolver.blockList;
    assert.equal(claude, METRO.resolver.blockList[0]);
    assert.ok(library?.test(`${LIBRARY}src/cli/main.mts`));
    assert.ok(!library?.test(COVERAGE_ENTRY));
    const single = withStoryCoverage({ ...METRO, resolver: { blockList: /^\/x\// } }, options);
    assert.deepEqual(
      single.resolver.blockList.map((pattern) => pattern.source),
      ['^\\/x\\/'],
    );
  });

  it('fails without a coverage section or a transformer to hand files on to', () => {
    assert.throws(
      () => withStoryCoverage(METRO, { ...options, config: { contract: {} } }),
      fails('STORY_COVERAGE=1 needs contract.coverage'),
    );
    assert.throws(
      () => withStoryCoverage(METRO, { ...options, config: null }),
      fails('needs contract.coverage'),
    );
    assert.throws(
      () => withStoryCoverage({}, options),
      fails('needs the Metro config to name its babelTransformerPath'),
    );
  });
});
