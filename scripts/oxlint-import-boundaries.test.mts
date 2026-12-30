import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin, { resolveSpecifier } from './oxlint-import-boundaries.mts';

// Main pins its ESLint boundaries by what ESLint reports on small fixtures
// (__tests__/eslintrc.spec.ts there); these are the same cases, run through oxlint's
// RuleTester against the plugin, plus the config that turns it on.

RuleTester.describe = describe;
RuleTester.it = it;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (file: string) => path.join(root, file);

type Config = { jsPlugins: string[]; rules: Record<string, unknown>; overrides: unknown[] };
const { default: config, LAYERS_BASELINE }: { default: Config; LAYERS_BASELINE: string[] } =
  await import(pathToFileURL(path.join(root, 'oxlint.config.mts')).href);

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

type Rule = Parameters<RuleTester['run']>[1];
const crossNamespace = plugin.rules['no-cross-namespace'] as unknown as Rule;
const layers = plugin.rules.layers as unknown as Rule;

/** Every way a module can reach another, so a boundary cannot be stepped around by
 *  writing the same dependency differently. */
const reachesOf = (aliased: string, relative: string): string[] => [
  `import { a } from '${aliased}'`,
  `import type { A } from '${aliased}'`,
  `export { a } from '${aliased}'`,
  `export * from '${aliased}'`,
  `export const load = () => import('${aliased}')`,
  `export const m = require('${aliased}')`,
  `import m = require('${aliased}')`,
  `import { a } from '${relative}'`,
];

const custodialFixture = 'app/custodial/lint-fixture.ts';
const selfCustodialFixtures: [string, string][] = [
  ['app/self-custodial/lint-fixture.ts', '../custodial/two-factor-session'],
  ['app/screens/self-custodial/lint-fixture.tsx', '../../custodial/two-factor-session'],
  [
    'app/screens/settings-screen/self-custodial/lint-fixture.tsx',
    '../../../custodial/two-factor-session',
  ],
];

tester.run('no-cross-namespace', crossNamespace, {
  valid: [
    // A namespace reaches its own code.
    {
      code: "import { a } from '@app/self-custodial/bridge'",
      filename: at('app/screens/self-custodial/lint-fixture.tsx'),
    },
    {
      code: "import { a } from '@app/custodial/two-factor-session'",
      filename: at(custodialFixture),
    },
    // A shared screen may render a namespace's component.
    {
      code: "import { A } from '@app/custodial/components/two-factor-home-card'",
      filename: at('app/screens/home-screen/lint-fixture.tsx'),
    },
    // A spec sits beside its module and is out of the rule's reach, as main's
    // __tests__ are.
    {
      code: "import { a } from '@app/self-custodial/bridge'",
      filename: at('app/custodial/lint-fixture.spec.ts'),
    },
    // A name that only starts like the namespace is not in it.
    {
      code: "import { a } from '@app/custodial-copy'",
      filename: at('app/self-custodial/lint-fixture.ts'),
    },
  ],
  invalid: [
    ...reachesOf('@app/self-custodial/bridge', '../self-custodial/bridge').map((code) => ({
      code,
      filename: at(custodialFixture),
    })),
    ...reachesOf(
      '@app/screens/self-custodial/mode-switch-success-screen',
      '../screens/self-custodial/mode-switch-success-screen',
    ).map((code) => ({ code, filename: at(custodialFixture) })),
    ...selfCustodialFixtures.flatMap(([fixture, relative]) =>
      reachesOf('@app/custodial/two-factor-session', relative).map((code) => ({
        code,
        filename: at(fixture),
      })),
    ),
  ].map((test) => ({ ...test, errors: 1 })),
});

const SDK = '@breeztech/breez-sdk-spark-react-native';

// One fixture per row of the Enforcement table in docs/architecture.md, so the table and
// the plugin's folders cannot drift apart.
tester.run('layers', layers, {
  valid: [
    // Documented as allowed: the self-custodial screen trees are part of the namespace
    // that owns the SDK.
    { code: `import { a } from '${SDK}'`, filename: at('app/screens/self-custodial/x.tsx') },
    {
      code: `import { a } from '${SDK}'`,
      filename: at('app/screens/settings-screen/self-custodial/x.tsx'),
    },
    { code: `import { a } from '${SDK}'`, filename: at('app/self-custodial/bridge/x.ts') },
    // A shared screen renders a namespace's component, and reads data through a hook.
    {
      code: "import { A } from '@app/self-custodial/components/a'",
      filename: at('app/screens/home-screen/x.tsx'),
    },
    {
      code: "import { useA } from '@app/hooks/use-a'",
      filename: at('app/screens/home-screen/x.tsx'),
    },
    // app/types reaches only its own and shared code.
    { code: "import { a } from '@app/utils/a'", filename: at('app/types/x.ts') },
    // Specs are out of reach.
    { code: "import { a } from '@app/screens/home-screen'", filename: at('app/hooks/x.spec.ts') },
    // Not checked yet (see docs/architecture.md).
    { code: `import { a } from '${SDK}'`, filename: at('app/navigation/x.ts') },
  ],
  invalid: [
    ['app/types/x.ts', '@app/hooks'],
    ['app/types/x.ts', '@app/hooks/use-a'],
    ['app/types/x.ts', '@app/graphql/generated'],
    ['app/types/x.ts', SDK],
    ['app/types/x.ts', '@app/screens/home-screen'],
    ['app/types/x.ts', '@app/custodial/two-factor-session'],
    ['app/types/x.ts', '@app/self-custodial/bridge'],
    ['app/hooks/x.ts', '@app/screens/home-screen'],
    ['app/utils/x.ts', SDK],
    ['app/components/x.tsx', '@app/screens/home-screen'],
    ['app/config/x.ts', SDK],
    ['app/store/x.ts', '@app/screens/home-screen'],
    ['app/graphql/x.ts', '@app/screens/home-screen'],
    ['app/custodial/x.ts', '@app/screens/home-screen'],
    ['app/self-custodial/x.ts', '@app/screens/home-screen'],
    ['app/screens/home-screen/x.tsx', '@app/self-custodial/bridge'],
    ['app/screens/home-screen/x.tsx', '@app/custodial/providers/restrictions'],
    ['app/screens/home-screen/x.tsx', SDK],
  ].flatMap(([file, source]) => [
    { code: `import { a } from '${source}'`, filename: at(file), errors: 1 },
    { code: `export { a } from '${source}'`, filename: at(file), errors: 1 },
  ]),
});

describe('resolveSpecifier', () => {
  it('maps the @app alias and relative paths to the repo path, and leaves packages', () => {
    assert.equal(resolveSpecifier('app/custodial/a.ts', '@app/hooks/x'), 'app/hooks/x');
    assert.equal(
      resolveSpecifier('app/screens/self-custodial/a.ts', '../../custodial/x'),
      'app/custodial/x',
    );
    assert.equal(resolveSpecifier('app/custodial/a.ts', './x'), 'app/custodial/x');
    assert.equal(resolveSpecifier('app/custodial/a.ts', 'react'), 'react');
  });
});

const oxlint = path.join(root, 'node_modules/.bin/oxlint');

/** The files oxlint reports a layer crossing in, with this config or `configFile`. */
const layerFindings = (files: string[], configFile: string): Set<string> => {
  const run = spawnSync(oxlint, ['-c', configFile, '-f', 'unix', ...files], {
    cwd: root,
    encoding: 'utf8',
  });
  return new Set(
    [...run.stdout.matchAll(/^(\S+?):\d+:\d+: .*import-boundaries\(layers\)/gm)].map(([, file]) =>
      path.relative(root, path.resolve(root, file)).split(path.sep).join('/'),
    ),
  );
};

describe('oxlint.config.mts', () => {
  it('turns both rules on as errors', () => {
    assert.ok(config.jsPlugins.includes('./scripts/oxlint-import-boundaries.mts'));
    assert.equal(config.rules['import-boundaries/no-cross-namespace'], 'error');
    assert.equal(config.rules['import-boundaries/layers'], 'error');
  });

  it('exempts exactly the baseline files from the layer rule, and nothing else', () => {
    const overrides = config.overrides as { files: string[]; rules: Record<string, unknown> }[];
    const exempt = overrides.filter(
      (override) => override.rules['import-boundaries/layers'] === 'off',
    );
    assert.equal(exempt.length, 1);
    assert.deepEqual(exempt[0].files, LAYERS_BASELINE);
    assert.deepEqual([...LAYERS_BASELINE].sort(), LAYERS_BASELINE, 'keep it sorted');
    assert.equal(new Set(LAYERS_BASELINE).size, LAYERS_BASELINE.length, 'no duplicates');
    for (const override of overrides) {
      assert.notEqual(override.rules['import-boundaries/no-cross-namespace'], 'off');
    }
  });

  // Shrink-only: a fixed file must leave the list, so the list cannot hide a new crossing.
  it('lists only files that still cross a layer', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'import-boundaries-'));
    const bare = path.join(dir, 'oxlintrc.json');
    fs.writeFileSync(
      bare,
      JSON.stringify({
        jsPlugins: [path.join(root, 'scripts/oxlint-import-boundaries.mts')],
        rules: { 'import-boundaries/layers': 'error' },
      }),
    );
    try {
      const crossing = layerFindings(LAYERS_BASELINE, bare);
      const fixed = LAYERS_BASELINE.filter((file) => !crossing.has(file));
      assert.deepEqual(fixed, [], 'no longer cross a layer: remove them from LAYERS_BASELINE');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags a layer crossing in a file that is not on the baseline', () => {
    const fixture = `app/screens/home-screen/import-boundaries-fixture-${process.pid}.ts`;
    fs.writeFileSync(
      path.join(root, fixture),
      "export { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';\n",
    );
    try {
      assert.ok(!LAYERS_BASELINE.includes(fixture));
      const found = layerFindings([fixture], path.join(root, 'oxlint.config.mts'));
      assert.deepEqual([...found], [fixture]);
    } finally {
      fs.rmSync(path.join(root, fixture), { force: true });
    }
  });

  // The boundaries are their own rules, so the colour-token warning keeps reaching the
  // account namespaces like every other tree: no override turns it off anywhere.
  it('leaves the legacy colour-token rule on in the account namespaces', () => {
    const overrides = config.overrides as { rules: Record<string, unknown> }[];
    for (const override of overrides) {
      assert.notEqual(override.rules['color-tokens/no-legacy'], 'off');
    }
  });

  it('documents the rules beside the Enforcement table', () => {
    const doc = fs.readFileSync(path.join(root, 'docs/architecture.md'), 'utf8');
    assert.match(doc, /scripts\/oxlint-import-boundaries\.mts/);
    assert.match(doc, /LAYERS_BASELINE/);
  });
});
