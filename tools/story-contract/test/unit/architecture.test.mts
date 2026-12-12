import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

/*
 * The layer rules, checked on every import in src/: domain depends on nothing, ports on the
 * domain, the app on both, adapters implement ports, and the CLI wires it all together.
 * The DSL and the testing helpers are the consumer's API, on the domain (and, for testing,
 * the resolver); the runtime is what runs inside the consumer's bundler. Only adapters, the
 * CLI and the runtime may touch I/O: Node's built-ins, packages and the
 * process globals.
 */

type Layer = 'domain' | 'ports' | 'app' | 'adapters' | 'cli' | 'dsl' | 'testing' | 'runtime';

type Rule = {
  readonly imports: readonly Layer[];
  readonly builtins: RegExp;
  readonly packages: boolean;
  readonly globals: boolean;
};

const NONE = /^$/;

const RULES: Readonly<Record<Layer, Rule>> = {
  domain: { imports: ['domain'], builtins: /^node:crypto$/, packages: false, globals: false },
  ports: { imports: ['domain', 'ports'], builtins: NONE, packages: false, globals: false },
  app: { imports: ['domain', 'ports', 'app'], builtins: NONE, packages: false, globals: false },
  adapters: {
    imports: ['domain', 'ports', 'adapters'],
    builtins: /^node:/,
    packages: true,
    globals: true,
  },
  cli: {
    imports: ['domain', 'ports', 'app', 'adapters', 'cli'],
    builtins: /^node:/,
    packages: false,
    globals: true,
  },
  // The public step DSL: plain builders over the domain, nothing a consumer's step module
  // could not run anywhere.
  dsl: { imports: ['domain', 'dsl'], builtins: NONE, packages: false, globals: false },
  // What runs inside the consumer's bundler (Metro): its config helper and transformer,
  // on the domain, with Node, packages (istanbul's plugin) and the process's environment.
  runtime: { imports: ['domain', 'runtime'], builtins: /^node:/, packages: true, globals: true },
  // The public helpers for a consumer's step tests: the real resolver, no I/O.
  testing: {
    imports: ['domain', 'ports', 'adapters', 'dsl', 'testing'],
    builtins: NONE,
    packages: false,
    globals: false,
  },
};

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const IMPORT =
  /(?:^|\s)(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const GLOBALS = /(?<![.\w])(?:process|console|globalThis)\./;
const COMMENTS = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

type Source = { readonly file: string; readonly layer: Layer; readonly text: string };

const sources = async (): Promise<Source[]> => {
  const files = (await readdir(SRC, { recursive: true })).filter((file) => file.endsWith('.mts'));
  return Promise.all(
    files.map(async (file) => ({
      file,
      layer: file.split(path.sep)[0] as Layer,
      text: (await readFile(path.join(SRC, file), 'utf8')).replace(COMMENTS, ''),
    })),
  );
};

const importsOf = (text: string): string[] =>
  [...text.matchAll(IMPORT)].map((match) => match[1] ?? match[2] ?? '');

const violation = (source: Source, specifier: string): string | null => {
  const rule = RULES[source.layer];
  if (specifier.startsWith('.')) {
    const target = path
      .relative(SRC, path.resolve(SRC, path.dirname(source.file), specifier))
      .split(path.sep)[0] as Layer;
    return rule.imports.includes(target) ? null : `${source.file} imports ${target} (${specifier})`;
  }
  if (specifier.startsWith('node:'))
    return rule.builtins.test(specifier) ? null : `${source.file} imports ${specifier}`;
  return rule.packages ? null : `${source.file} imports the package ${specifier}`;
};

describe('architecture', async () => {
  const all = await sources();

  it('puts every source file in a layer', () => {
    assert.ok(all.length > 0);
    assert.deepEqual(
      all.filter((source) => !(source.layer in RULES)).map((source) => source.file),
      [],
    );
  });

  it('keeps every import inside the layer rules', () => {
    const violations = all.flatMap((source) =>
      importsOf(source.text).flatMap((specifier) => violation(source, specifier) ?? []),
    );
    assert.deepEqual(violations, []);
  });

  it('keeps the process and console globals out of domain, ports and app', () => {
    const offenders = all.filter(
      (source) => !RULES[source.layer].globals && GLOBALS.test(source.text),
    );
    assert.deepEqual(
      offenders.map((source) => source.file),
      [],
    );
  });

  it('would catch a crossing', () => {
    const domain: Source = { file: 'domain/x.mts', layer: 'domain', text: '' };
    assert.equal(
      violation(domain, '../app/import-stories.mts'),
      'domain/x.mts imports app (../app/import-stories.mts)',
    );
    assert.equal(violation(domain, 'node:fs'), 'domain/x.mts imports node:fs');
    assert.equal(
      violation(domain, '@cucumber/gherkin'),
      'domain/x.mts imports the package @cucumber/gherkin',
    );
    assert.ok(GLOBALS.test('process.exitCode = 1') && !GLOBALS.test('source.process.x'));
    assert.deepEqual(
      importsOf(
        "import type { A } from './a.mts';\nexport { b } from \"../b.mts\";\nawait import('c');",
      ),
      ['./a.mts', '../b.mts', 'c'],
    );
  });
});
