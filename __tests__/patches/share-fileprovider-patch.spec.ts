import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the react-native-share FileProvider patch. 12.1.1 dropped the root-path entry
 * that covered the app's external cache, where share-csv writes its base64 file and
 * view-shot can put a capture; sharing a file from there then fails on Android with a
 * null content URI. The patch adds back exactly that directory, not the whole file
 * system root-path exposed. The artifact under test is a source patch, so
 * source-coupling here is intentional.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-share';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersion = (): string => {
  const file = readdirSync(join(REPO_ROOT, 'patches')).find(
    (name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'),
  );
  if (!file) throw new Error(`No patch file found for ${PKG}`);
  return file.slice(`${PKG}@`.length, -'.patch'.length);
};

const providerPaths = (): string =>
  readFileSync(
    join(REPO_ROOT, 'node_modules', PKG, 'android/src/main/res/xml/share_download_paths.xml'),
    'utf8',
  );

describe('react-native-share FileProvider patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installedVersion());
  });

  it("shares from the app's own external cache", () => {
    expect(providerPaths()).toMatch(/<external-cache-path name="rnshare3" path="\/" \/>/);
  });

  it('does not bring back the whole-filesystem root-path', () => {
    expect(providerPaths()).not.toContain('<root-path');
  });
});
