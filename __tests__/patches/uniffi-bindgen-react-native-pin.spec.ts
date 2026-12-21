import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * Guards the hand-pinned helper library of the Breez SDK.
 *
 * Breez 0.32 depends on uniffi-bindgen-react-native through a git commit of Breez's own
 * fork (upstream 0.29.3-1 plus the RustBuffer.h fix for 32-bit ARM and a build-time
 * codegen template change in 0da551c7 with no runtime cpp/ changes). pnpm refuses a git
 * subdependency, so pnpm-workspace.yaml overrides it with the registry 0.29.3-1, and
 * patches/uniffi-bindgen-react-native@0.29.3-1.patch adds the same fix. That override
 * wins silently: a later Breez asking for another helper would still get this one, and a
 * native/JS mismatch only shows when the wallet starts.
 *
 * So these checks fail on any Breez upgrade that changes what it asks for. When they do:
 * compare Breez's new helper (the fork commit, or the npm version it names) with upstream,
 * then update the override and the patch to match, or remove both if Breez now depends on
 * an npm release carrying the fix (upstream has it since 0.30.0-1).
 */

const REPO_ROOT = join(__dirname, '..', '..');
const BREEZ = '@breeztech/breez-sdk-spark-react-native';
const HELPER = 'uniffi-bindgen-react-native';

/** The fork commit the override and patch were checked against. */
const VETTED_FORK_REF =
  'git+https://github.com/breez/uniffi-bindgen-react-native.git#0da551c7d401820aaea2068864f140a03a93b8ab';

const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8');
const breezDir = realpathSync(join(REPO_ROOT, 'node_modules', ...BREEZ.split('/')));
const breezPackage = JSON.parse(read(breezDir, 'package.json'));
const workspace = read(REPO_ROOT, 'pnpm-workspace.yaml');

const overrideVersion = (): string | undefined =>
  new RegExp(`^\\s+'${BREEZ}>${HELPER}': '([^']+)'`, 'm').exec(workspace)?.[1];

/** The helper as Breez resolves it, not whichever copy happens to sit at the root. */
const helperDir = (): string =>
  dirname(createRequire(join(breezDir, 'package.json')).resolve(`${HELPER}/package.json`));

describe('the Breez SDK helper pin (uniffi-bindgen-react-native)', () => {
  it('is still the fork commit the override was checked against', () => {
    expect(breezPackage.dependencies[HELPER]).toBe(VETTED_FORK_REF);
  });

  it("matches the helper version Breez's iOS pod asks for", () => {
    const podspec = read(breezDir, 'BreezSdkSparkReactNative.podspec');
    const podVersion = new RegExp(`s\\.dependency\\s+"${HELPER}",\\s+"([^"]+)"`).exec(podspec)?.[1];
    expect(podVersion).toBeDefined();
    expect(overrideVersion()).toBe(podVersion);
  });

  it('installs the overridden version for Breez', () => {
    expect(JSON.parse(read(helperDir(), 'package.json')).version).toBe(overrideVersion());
  });

  it('carries the 32-bit fix: a patch for that exact version, applied', () => {
    const version = overrideVersion();
    expect(existsSync(join(REPO_ROOT, 'patches', `${HELPER}@${version}.patch`))).toBe(true);
    expect(workspace).toContain(`'${HELPER}@${version}': patches/${HELPER}@${version}.patch`);

    const header = read(helperDir(), 'cpp', 'includes', 'RustBuffer.h');
    expect(header).toMatch(/uint64_t capacity;\s*uint64_t len;/);
    expect(header).not.toMatch(/size_t capacity;/);
  });
});
