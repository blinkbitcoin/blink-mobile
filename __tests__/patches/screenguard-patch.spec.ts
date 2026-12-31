import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the react-native-screenguard patch so it cannot silently stop applying on a
 * dependency bump. Without it, activateShield returns when there is no current activity,
 * register() resolves, and the screen guard shows a seed phrase on a screen that never
 * got FLAG_SECURE. The artifact under test is the library's Android source, so
 * source-coupling here is intentional.
 * Upstream: https://github.com/gbumps/react-native-screenguard/issues/133
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-screenguard';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersions = (): string[] =>
  readdirSync(join(REPO_ROOT, 'patches'))
    .filter((name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'))
    .map((name) => name.slice(`${PKG}@`.length, -'.patch'.length));

const activateShield = (): string => {
  const source = readFileSync(
    join(
      REPO_ROOT,
      'node_modules',
      PKG,
      'android/src/main/java/com/screenguard/ScreenGuardModule.java',
    ),
    'utf8',
  );
  const start = source.indexOf('public void activateShield(');
  return source.slice(start, source.indexOf('mainActivityRef', start));
};

describe('react-native-screenguard patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersions()).toEqual([installedVersion()]);
  });

  it('throws instead of returning when there is no activity to set FLAG_SECURE on', () => {
    const source = activateShield();

    expect(source).toContain(
      'throw new IllegalStateException("No current activity, FLAG_SECURE was not applied")',
    );
    expect(source).not.toMatch(/currentActivity == null\)\s*\{\s*return;/);
  });
});
