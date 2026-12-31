import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * react-native-fast-confetti imports @shopify/react-native-skia, which this app no longer
 * installs: it runs the same library under its unscoped name, react-native-skia (moved
 * with victory-native 44). patches/react-native-fast-confetti@*.patch (a pnpm patch)
 * points the package's imports there. The confetti spec mocks the package, so this is the
 * only check that would notice the patch going missing; without it Metro would fail to
 * resolve @shopify/react-native-skia when the card onboarding confetti loads.
 */
const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-fast-confetti';
const PKG_ROOT = join(REPO_ROOT, 'node_modules', PKG);

const installed = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')) as {
  version: string;
  peerDependencies: Record<string, string>;
};

const patchVersion = (): string | undefined =>
  readdirSync(join(REPO_ROOT, 'patches'))
    .find((name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'))
    ?.slice(`${PKG}@`.length, -'.patch'.length);

/** Every JS module under a folder, with its source. */
const sources = (dir: string): [string, string][] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(js|tsx?)$/.test(file))
    .map((file) => [file, readFileSync(join(dir, file), 'utf8')]);

describe('react-native-fast-confetti on react-native-skia', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installed.version);
  });

  it.each(['lib/module', 'src'])('imports no @shopify/react-native-skia from %s', (dir) => {
    const modules = sources(join(PKG_ROOT, dir));
    expect(modules.length).toBeGreaterThan(0);
    expect(modules.filter(([, source]) => source.includes('@shopify/react-native-skia'))).toEqual(
      [],
    );
  });

  it('draws with the Skia the app installs', () => {
    const modules = sources(join(PKG_ROOT, 'lib/module'));
    expect(modules.some(([, source]) => source.includes("'react-native-skia'"))).toBe(true);
    expect(installed.peerDependencies).toHaveProperty('react-native-skia');
    expect(installed.peerDependencies).not.toHaveProperty('@shopify/react-native-skia');
  });
});
