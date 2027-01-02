import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * React Native's TurboModule interop can't pass a JS number to an Objective-C pointer
 * argument: it throws "Objective C type NSInteger is unsupported" before the method runs.
 * Upstream react-native-fs declares `read`'s length and position as `NSInteger *`, so on
 * iOS every `RNFS.read` rejected and the wallet log export always failed (#4373).
 * patches/react-native-fs@*.patch (a pnpm patch) fixes the signature; the JS specs mock the module, so
 * this is the only check that would notice the patch going missing.
 */
const exportedMethods = (source: string): string[] =>
  source.match(/RCT_EXPORT_METHOD\([^{]*/g) ?? [];

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-fs';

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersion = (): string | undefined =>
  readdirSync(join(REPO_ROOT, 'patches'))
    .find((name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'))
    ?.slice(`${PKG}@`.length, -'.patch'.length);

const PRIMITIVE_POINTER = /\((?:NSInteger|NSUInteger|int|long|double|float|BOOL)\s*\*\)/;

describe('react-native-fs iOS module', () => {
  const source = readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'RNFSManager.m'), 'utf8');

  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installedVersion());
  });

  it('exports read', () => {
    expect(exportedMethods(source).some((method) => method.includes('(read:'))).toBe(true);
  });

  it('takes no exported argument as a pointer to a number', () => {
    const offending = exportedMethods(source).filter((method) => PRIMITIVE_POINTER.test(method));
    expect(offending).toEqual([]);
  });
});
