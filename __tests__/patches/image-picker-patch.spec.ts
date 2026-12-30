import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the react-native-image-picker patch, which the gallery QR scan (scanning-qrcode-screen)
 * depends on. Three fixes, none of them released upstream as of 8.3.0:
 * - Android hands the picker's result to the callback once: a second activity result (a
 *   race between the result and a cancel) no longer calls a callback already consumed.
 * - Android decodes a large photo downsampled to the size it is resized to, instead of at
 *   full resolution first, which could run out of memory on a big gallery image.
 * - iOS decodes a large photo straight to a bounded thumbnail, for the same reason.
 * Drop a fix here, and the hunk in the patch, when a release carries it.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'react-native-image-picker';
const pkgFile = (path: string): string =>
  readFileSync(join(REPO_ROOT, 'node_modules', PKG, path), 'utf8');

const installedVersion = (): string => JSON.parse(pkgFile('package.json')).version;

const patchVersion = (): string => {
  const file = readdirSync(join(REPO_ROOT, 'patches')).find(
    (name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'),
  );
  if (!file) throw new Error(`No patch file found for ${PKG}`);
  return file.slice(`${PKG}@`.length, -'.patch'.length);
};

describe('react-native-image-picker patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installedVersion());
  });

  it('consumes the Android callback once, under a lock', () => {
    const module = pkgFile('android/src/main/java/com/imagepicker/ImagePickerModuleImpl.java');
    expect(module).toContain('synchronized (this)');
    expect(module).toContain('cb.invoke(response)');
  });

  it('decodes a large Android image downsampled', () => {
    const utils = pkgFile('android/src/main/java/com/imagepicker/Utils.java');
    expect(utils).toContain('static int calculateInSampleSize(');
    expect(utils).toContain('BitmapFactory.decodeStream(imageStream, null, decodeOptions)');
  });

  it('decodes a large iOS image to a bounded thumbnail', () => {
    expect(pkgFile('ios/ImagePickerUtils.mm')).toContain('CGImageSourceCreateThumbnailAtIndex');
    expect(pkgFile('ios/ImagePickerManager.mm')).toContain('[ImagePickerUtils boundedImage:image');
  });
});
