import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the credentials-manager patch so it cannot silently stop applying on a dependency
 * bump, and the signUpWithPassword fix 0.8.2 shipped upstream (blink carried it as a patch
 * before) so a downgrade cannot bring that bug back. The artifact under test is the
 * library's Android source, so source-coupling here is intentional.
 * Upstream: https://github.com/benjamineruvieru/react-native-credentials-manager/issues/23
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-credentials-manager';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersions = (): string[] =>
  readdirSync(join(REPO_ROOT, 'patches'))
    .filter((name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'))
    .map((name) => name.slice(`${PKG}@`.length, -'.patch'.length));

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

describe('react-native-credentials-manager patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersions()).toEqual([installedVersion()]);
  });

  it('has the WritableMap fix to signUpWithPassword (no raw promise.resolve(mapOf))', () => {
    const source = newarchModule();
    expect(source).toContain('Arguments.createMap()');
    expect(source).not.toMatch(/promise\.resolve\(\s*mapOf/);
  });

  /** The save's rejection names the exception's class, so JS can tell a dismissed sheet
   *  or a phone with no password manager from a failure. */
  it("rejects a save with a code after the exception's class", () => {
    const source = newarchModule();

    expect(source).toContain('is CreateCredentialCancellationException -> "USER_CANCELED"');
    expect(source).toContain('-> "NO_CREATE_OPTION"');
    expect(source).toContain('promise.reject(code, e.message.toString())');
  });

  /** A provider's own exception escaped the coroutine and crashed the app. */
  it('rejects a save that fails with any other exception instead of crashing', () => {
    expect(newarchModule()).toContain('catch (e: Exception) {');
    expect(newarchModule()).toContain('promise.reject("CREDENTIAL_ERROR", e.message.toString())');
  });
});
