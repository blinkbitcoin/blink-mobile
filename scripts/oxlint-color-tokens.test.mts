import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin, { LEGACY_BLUES, LEGACY_NAME, STATIC_NAMES } from './oxlint-color-tokens.mts';

// Main pins its ESLint guard by what ESLint reports on small fixtures
// (app/rne-theme/__tests__/colors-lint.spec.ts there); these are the same cases, run
// through oxlint's RuleTester against the plugin, plus the config that scopes it.

RuleTester.describe = describe;
RuleTester.it = it;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

// Loaded by URL so the type check stays out of the config, as before: the shared
// preset types its plugin lists as plain strings, which oxlint's own types reject.
type Config = {
  jsPlugins: string[];
  rules: Record<string, unknown>;
  overrides: { files: string[]; rules: Record<string, unknown> }[];
};
const { default: config, STATIC_ALLOWED }: { default: Config; STATIC_ALLOWED: string[] } =
  await import(pathToFileURL(path.join(root, 'oxlint.config.mts')).href);

// `/** @deprecated … */` keys in themed.d.ts are the legacy names.
const deprecatedKeys = [
  ...read('app/rne-theme/themed.d.ts').matchAll(
    /\/\*\* @deprecated[^*]*\*\/\s*(?:readonly )?(\w+):/g,
  ),
].map(([, name]) => name);

// The palette's keys, from colors.ts's semantic, role and static tokens as themed.d.ts types them.
const paletteKeys = [
  ...read('app/rne-theme/themed.d.ts').matchAll(/^\s+(?:readonly )?(\w+): string/gm),
].map(([, name]) => name);
const currentKeys = paletteKeys.filter(
  (key) => !deprecatedKeys.includes(key) && !key.startsWith('static'),
);

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

// The plugin types the ESTree nodes it reads loosely; oxlint's own Rule type is the
// one RuleTester takes.
type Rule = Parameters<RuleTester['run']>[1];
const legacy = plugin.rules['no-legacy'] as unknown as Rule;
const staticRule = plugin.rules['no-static'] as unknown as Rule;

tester.run('no-legacy', legacy, {
  valid: [
    `const { ${currentKeys.join(', ')} } = theme.colors`,
    ...currentKeys.map((key) => `const c = colors.${key}`),
    // Legacy names on objects that are not a palette alone.
    'const c = variant.primary.title',
    'const { primary } = variant',
    // Known gap, as in main: a key chosen at runtime is invisible.
    'const name = "grey2"; const c = colors[name]',
    // Nothing to report: a pattern with a rest element, a computed key, or no source.
    'const { ...rest } = colors',
    'const { [key]: c } = colors',
    'for (const { grey2 } of list) use(grey2)',
    'function f({ grey2 }) { return grey2 }',
    // No replacement yet, so not flagged here (oxlint runs with --deny-warnings).
    ...LEGACY_BLUES.map((key) => `const c = colors.${key}`),
  ],
  invalid: [
    'const c = colors.grey2',
    'const c = theme.colors.grey2',
    'const c = theme.darkColors?.grey0',
    'const c = themeColors.primary',
    'const c = colors["grey2"]',
    'const { grey2 } = colors',
    'const { grey2: g } = theme.colors',
    'const { colors: { grey2 } } = theme',
    'const { theme: { colors: { grey2 } } } = useTheme()',
    'makeStyles(({ colors: { grey2 } }) => ({ a: { color: grey2 } }))',
    'let grey2; ({ grey2 } = colors)',
  ].map((code) => ({ code, errors: 1 })),
});

tester.run('no-static', staticRule, {
  valid: ['const c = colors.accent', 'const { accent } = colors', 'const c = colors[name]'],
  invalid: [
    { code: 'const c = colors.staticWhite', errors: 1 },
    { code: 'const c = colors.staticBlue', errors: 1 },
    { code: 'const { staticWhite } = colors', errors: 1 },
    { code: "const c = colors['staticBlack']", errors: 1 },
  ],
});

describe('legacy color token names', () => {
  it('finds the legacy names in themed.d.ts', () => {
    assert.ok(deprecatedKeys.length > 0);
    for (const key of deprecatedKeys) assert.ok(paletteKeys.includes(key), key);
  });

  it('flags every legacy name but blue5, which has no replacement yet', () => {
    for (const key of deprecatedKeys) {
      assert.equal(LEGACY_NAME.test(key), !LEGACY_BLUES.includes(key), key);
    }
  });

  it('flags no current token', () => {
    for (const key of currentKeys) assert.equal(LEGACY_NAME.test(key), false, key);
  });

  it('lists every static token of the palette', () => {
    const staticKeys = paletteKeys.filter((key) => key.startsWith('static'));
    assert.deepEqual([...STATIC_NAMES].sort(), staticKeys.sort());
  });
});

describe('oxlint.config.mts', () => {
  it('turns both rules on, the legacy one at main’s warning level', () => {
    assert.equal(config.rules['color-tokens/no-legacy'], 'warn');
    assert.equal(config.rules['color-tokens/no-static'], 'error');
    assert.ok(config.jsPlugins.includes('./scripts/oxlint-color-tokens.mts'));
  });

  it('exempts the allowlisted files from the static rule', () => {
    const exempt = config.overrides.find(
      (override) => override.rules['color-tokens/no-static'] === 'off',
    );
    assert.deepEqual(exempt?.files, STATIC_ALLOWED);
  });

  it('allows static tokens on a component that paints a fixed-colour surface', () => {
    assert.ok(STATIC_ALLOWED.includes('app/components/blink-card/**'));
  });

  it('allows a single use with a disable comment that says why', () => {
    // Disable comments are the linter's, not the rule's: RuleTester skips them, so this
    // runs oxlint itself, with this config, on a file outside the allowlist.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'color-tokens-'));
    const file = path.join(dir, 'screen.ts');
    fs.writeFileSync(
      file,
      [
        'export const shadow = (colors: { staticBlack: string }) =>',
        '  // oxlint-disable-next-line color-tokens/no-static -- a shadow is black in both modes',
        '  colors.staticBlack;',
        'export const fill = (colors: { staticBlack: string }) => colors.staticBlack;',
        '',
      ].join('\n'),
    );
    const run = spawnSync(
      path.join(root, 'node_modules/.bin/oxlint'),
      ['-f', 'unix', '-c', path.join(root, 'oxlint.config.mts'), file],
      { cwd: root, encoding: 'utf8' },
    );
    fs.rmSync(dir, { recursive: true, force: true });

    const reported = [
      ...run.stdout.matchAll(/screen\.ts:(\d+):\d+:.*\[Error\/color-tokens\(no-static\)\]/g),
    ];
    assert.deepEqual(
      reported.map(([, line]) => line),
      ['4'],
      run.stdout,
    );
  });
});
