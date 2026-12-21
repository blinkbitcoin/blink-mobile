import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isInstalled,
  meawalletMppDependencies,
  meawalletMppModules,
  root,
} from './meawallet-mpp.mts';

const VENDORED_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../vendor/meawallet/react-native-mpp',
);

describe('meawallet-mpp', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meawallet-mpp-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const vendor = () => fs.writeFileSync(path.join(dir, 'package.json'), '{}');

  it('points at the copy the install script vendors', () => {
    assert.equal(root, VENDORED_ROOT);
  });

  it('counts the SDK as installed once its package.json is there', () => {
    vendor();

    assert.equal(isInstalled(dir), true);
  });

  it('counts the SDK as missing without it', () => {
    assert.equal(isInstalled(dir), false);
  });

  it('reads the vendored copy by default', () => {
    assert.equal(isInstalled(), fs.existsSync(path.join(VENDORED_ROOT, 'package.json')));
  });

  describe('metro.config', () => {
    it('resolves nothing extra where the MeaWallet SDK is not vendored', () => {
      assert.deepEqual(meawalletMppModules(dir), {});
    });

    it('resolves the package to the vendored SDK where it is installed', () => {
      vendor();

      assert.deepEqual(meawalletMppModules(dir), { '@meawallet/react-native-mpp': dir });
    });
  });

  describe('react-native.config', () => {
    it('links nothing extra where the MeaWallet SDK is not vendored', () => {
      assert.deepEqual(meawalletMppDependencies(dir), {});
    });

    it('links the vendored MeaWallet SDK where it is installed', () => {
      vendor();

      assert.deepEqual(meawalletMppDependencies(dir), {
        '@meawallet/react-native-mpp': { root: dir },
      });
    });
  });

  it('defaults both configs to the vendored copy', () => {
    const expected = isInstalled();

    assert.equal(Object.keys(meawalletMppModules()).length > 0, expected);
    assert.equal(Object.keys(meawalletMppDependencies()).length > 0, expected);
  });

  /** The build configs themselves, as Metro and the React Native CLI load them. */
  describe('the build configs', () => {
    it('resolve the package in Metro exactly where it is vendored', async () => {
      const { default: metro } = await import('../metro.config.ts');

      for (const [name, target] of Object.entries(meawalletMppModules())) {
        assert.equal(metro.resolver.extraNodeModules?.[name], target);
      }
      assert.equal(
        '@meawallet/react-native-mpp' in (metro.resolver.extraNodeModules ?? {}),
        isInstalled(),
      );
    });

    it('link the package in the React Native CLI exactly where it is vendored', async () => {
      /** Plain JavaScript, as the CLI reads it: no declarations to type it by. */
      const configPath = '../react-native.config.mjs';
      const { default: reactNative } = (await import(configPath)) as {
        default: { dependencies: unknown };
      };

      assert.deepEqual(reactNative.dependencies, meawalletMppDependencies());
    });

    /** Modules load when first used rather than all at startup. */
    it('keep requires inline', async () => {
      const { default: metro } = await import('../metro.config.ts');
      const options = await metro.transformer.getTransformOptions?.(
        [],
        { dev: false, hot: true, platform: 'ios' },
        async () => [],
      );

      assert.equal(options?.transform?.inlineRequires, true);
    });
  });
});
