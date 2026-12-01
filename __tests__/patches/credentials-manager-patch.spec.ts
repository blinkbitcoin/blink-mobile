import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guards the credentials-manager signUpWithPassword fix. blink carried it as a patch
 * until 0.8.2 shipped the same fix upstream; this keeps a downgrade, or a release that
 * reverts it, from bringing the bug back unnoticed. The artifact under test is the
 * library's Android source, so source-coupling here is intentional.
 * Upstream: https://github.com/benjamineruvieru/react-native-credentials-manager/issues/23
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-credentials-manager';

const leftoverPatches = (): string[] =>
  readdirSync(join(REPO_ROOT, 'patches')).filter(
    (name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'),
  );

const newarchModule = (): string =>
  readFileSync(
    join(
      REPO_ROOT,
      'node_modules',
      PKG,
      'android/src/newarch/java/com/credentialsmanager/CredentialsManagerModule.kt',
    ),
    'utf8',
  );

describe('react-native-credentials-manager signUpWithPassword fix', () => {
  it('comes from the release itself, with no local patch left over', () => {
    expect(leftoverPatches()).toEqual([]);
  });

  it('has the WritableMap fix to signUpWithPassword (no raw promise.resolve(mapOf))', () => {
    const source = newarchModule();
    expect(source).toContain('Arguments.createMap()');
    expect(source).not.toMatch(/promise\.resolve\(\s*mapOf/);
  });
});
