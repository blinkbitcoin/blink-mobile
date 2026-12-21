import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the react-native-webview types patch. 14.0.1's index.d.ts declares
 * `WebView<P = undefined>`, and `WebViewProps & undefined` is never, so no `<WebView>` element
 * type-checks; the patch restores the `{}` default 13.x shipped. Types only: no runtime code
 * changes. Drop the patch when a release fixes the default.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-webview';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersion = (): string => {
  const file = readdirSync(join(REPO_ROOT, 'patches')).find(
    (name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'),
  );
  if (!file) throw new Error(`No patch file found for ${PKG}`);
  return file.slice(`${PKG}@`.length, -'.patch'.length);
};

describe('react-native-webview types patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installedVersion());
  });

  it('defaults the WebView prop parameter to {} so element props are not never', () => {
    const types = readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'index.d.ts'), 'utf8');
    expect(types).toContain('declare class WebView<P = {}>');
    expect(types).not.toContain('declare class WebView<P = undefined>');
  });
});
