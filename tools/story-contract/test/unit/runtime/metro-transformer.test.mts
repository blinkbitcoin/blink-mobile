import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformFromAstSync } from '@babel/core';
import { SETTINGS_ENV, type TransformerSettings } from '../../../src/runtime/metro.mts';

/*
 * The transformer reads its settings from the environment when Metro loads it, so they are
 * set before it is imported, with a stand-in for the consumer's own transformer that parses
 * what it is given.
 */

const UPSTREAM = fileURLToPath(
  new URL('../../fixtures/runtime/fake-upstream.cjs', import.meta.url),
);
const ROOT = '/repo';
const ENTRY = '/lib/runtime/coverage-entry.cjs';

const SETTINGS: TransformerSettings = {
  upstream: UPSTREAM,
  root: ROOT,
  include: ['app/**/*.ts'],
  exclude: ['**/*.spec.ts'],
  url: 'http://10.0.2.2:4010',
  entry: ENTRY,
  main: '/repo/index.tsx',
};

process.env[SETTINGS_ENV] = JSON.stringify(SETTINGS);
const { coverageTransformer, getCacheKey, settingsFrom, transform, URL_PLACEHOLDER } = await import(
  '../../../src/runtime/metro-transformer.mts'
);

type Result = { upstream: { src: string }; ast: unknown };

const args = (filename: string, src = 'export const a = 1;') => ({
  filename,
  src,
  options: { projectRoot: ROOT },
});

/** The code a syntax tree prints as. */
const codeOf = (ast: unknown): string =>
  transformFromAstSync(ast as never, '', { babelrc: false, configFile: false })?.code ?? '';

/** Stand-ins for the consumer's transform, answering a tree or not, and for Babel. */
const toolsWith = (babel: { transformFromAstSync: () => null }, ast?: unknown) => ({
  upstream: { transform: () => (ast === undefined ? { code: 'x' } : { ast }) },
  istanbul: null,
  babel,
});

describe('the coverage transformer', () => {
  it('instruments a file coverage counts, after the consumer’s own transform', async () => {
    const result = (await transform(
      args('app/a.ts', 'export const main = (x) => (x ? 1 : 2);\n'),
    )) as Result;
    const code = codeOf(result.ast);
    assert.match(code, /__coverage__/);
    assert.match(code, /globalThis/);
    assert.doesNotMatch(code, /new Function/);
  });

  it('leaves code the consumer’s transform turned into text alone, as worklets are', async () => {
    const worklet = 'export const style = { code: "function f() { return x.value; }" };\n';
    const code = codeOf(((await transform(args('app/w.ts', worklet))) as Result).ast);
    assert.match(code, /"function f\(\) \{ return x\.value; \}"/);
  });

  it('hands every other file on as it is', async () => {
    for (const filename of ['app/a.spec.ts', 'lib/x.ts', '../outside/app/a.ts', 'app/a.svg']) {
      const given = args(filename, 'x;');
      const result = (await transform(given)) as Result;
      assert.deepEqual(result.upstream, given, filename);
      assert.doesNotMatch(codeOf(result.ast), /__coverage__/, filename);
    }
  });

  it('writes the URL into the coverage module, and has the app’s entry require it first', async () => {
    const entry = (await transform(args(ENTRY, `const url = ${URL_PLACEHOLDER};`))) as Result;
    assert.equal(entry.upstream.src, 'const url = "http://10.0.2.2:4010";');
    const main = (await transform(args('index.tsx', 'import App from "./app";'))) as Result;
    assert.equal(
      main.upstream.src,
      'require("/lib/runtime/coverage-entry.cjs");\nimport App from "./app";',
    );
  });

  it('gives back what the consumer’s transform gave when there is no tree to instrument', async () => {
    const never = {
      transformFromAstSync: () => {
        throw new Error('nothing to instrument');
      },
    };
    const noTree = coverageTransformer(SETTINGS, toolsWith(never as never));
    assert.deepEqual(await noTree.transform(args('app/a.ts')), { code: 'x' });
    const nothingBack = coverageTransformer(
      SETTINGS,
      toolsWith({ transformFromAstSync: () => null }, 'tree'),
    );
    assert.deepEqual(await nothingBack.transform(args('app/a.ts')), { ast: 'tree' });
  });

  it('keys its cache by the consumer’s key and the settings', () => {
    assert.equal(getCacheKey(), `upstream-key\nstory-coverage\n${JSON.stringify(SETTINGS)}`);
    const bare = coverageTransformer(SETTINGS, {
      upstream: { transform: () => ({}) },
      istanbul: null,
      babel: { transformFromAstSync: () => null },
    });
    assert.equal(bare.getCacheKey(), `\nstory-coverage\n${JSON.stringify(SETTINGS)}`);
  });

  it('fails when used without withStoryCoverage', () => {
    assert.throws(() => settingsFrom(undefined), /STORY_COVERAGE_TRANSFORMER is not set/);
  });
});
