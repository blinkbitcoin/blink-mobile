import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the react-native-secure-key-store patch so it cannot silently stop applying on a
 * dependency bump. Without it, an Android write or remove that never reached disk reports
 * success (and a later commit saves the refused edit after all), and an iOS keychain read
 * that failed reads as a key that is not there, which the app lock takes as "no PIN set".
 * The artifact under test is the library's native source, so source-coupling here is
 * intentional.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-secure-key-store';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersions = (): string[] =>
  readdirSync(join(REPO_ROOT, 'patches'))
    .filter((name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'))
    .map((name) => name.slice(`${PKG}@`.length, -'.patch'.length));

const source = (path: string): string =>
  readFileSync(join(REPO_ROOT, 'node_modules', PKG, path), 'utf8');

describe('react-native-secure-key-store patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersions()).toEqual([installedVersion()]);
  });

  it('builds Android from mavenCentral, not the read-only jcenter', () => {
    expect(source('android/build.gradle')).not.toContain('jcenter()');
  });

  it('throws on Android when a write or a remove does not reach disk', () => {
    const java = source(
      'android/src/main/java/com/reactlibrary/securekeystore/RNSecureKeyStoreModule.java',
    );

    expect(java).toContain('private boolean commitOrUndo(SharedPreferences.Editor edit)');
    expect(java).toContain('throw new IOException("write did not reach disk")');
    expect(java).toContain('throw new IOException("remove did not reach disk")');
  });

  it('rejects an iOS keychain read that failed for any reason but a missing key', () => {
    const objc = source('ios/RNSecureKeyStore.m');

    expect(objc).toContain('if (status == errSecItemNotFound)');
    expect(objc).toContain('key could not be read');
  });
});
