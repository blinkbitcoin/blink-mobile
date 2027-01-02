import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { A11yOptions } from '@blinkbitcoin/app-tooling/presets/oxlint-a11y';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type Config = { jsPlugins: string[]; rules: Record<string, unknown> };
const { default: config, A11Y_OPTIONS }: { default: Config; A11Y_OPTIONS: Partial<A11yOptions> } =
  await import(pathToFileURL(path.join(root, 'oxlint.config.mts')).href);

// a11y/accessible-name is the shared preset's (@blinkbitcoin/app-tooling's
// presets/oxlint-a11y.mjs, tested there); this file holds the app's half: its lists.
describe('oxlint.config.mts: a11y/accessible-name', () => {
  it('is on as an error, with the app’s lists added to the defaults, and no baseline', () => {
    assert.ok(config.jsPlugins.some((plugin) => plugin.endsWith('/presets/oxlint-a11y.mjs')));
    const [level, options] = config.rules['a11y/accessible-name'] as [string, Partial<A11yOptions>];
    assert.equal(level, 'error');
    for (const [key, names] of Object.entries(A11Y_OPTIONS)) {
      for (const name of names as string[]) {
        assert.ok(
          (options[key as keyof A11yOptions] as string[]).includes(name),
          `${key}: ${name}`,
        );
      }
    }
  });

  it('names only components the app declares', () => {
    const sources = fs
      .readdirSync(path.join(root, 'app'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.spec.tsx'))
      .map((file) => fs.readFileSync(path.join(root, 'app', file), 'utf8'))
      .join('\n');
    for (const name of A11Y_OPTIONS.namedComponents ?? []) {
      assert.match(sources, new RegExp(`(const|function) ${name}\\b`), name);
    }
  });
});
