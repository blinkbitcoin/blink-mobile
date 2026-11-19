import fs from 'node:fs';
import path from 'node:path';

/**
 * The ceiling is a prop. Native applies it to both the font and an explicit lineHeight.
 * This pins that contract to the React Native we ship, so a later upgrade that stops
 * capping the line box fails here instead of clipping text in the app.
 */
const ROOT = path.join(__dirname, '..', '..');
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const walk = (relative: string): string[] => {
  const dir = path.join(ROOT, relative);
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(relative, entry.name);
    if (entry.isDirectory()) return walk(entryPath);
    // Our specs sit beside the code in app/, this one included: only sources count.
    return entry.isFile() && /\.tsx?$/.test(entry.name) && !/\.spec\./.test(entry.name)
      ? [entryPath]
      : [];
  });
};

describe('pinned React Native line-height contract', () => {
  const version = JSON.parse(read('package.json')).dependencies['react-native'];

  it('ships the React Native this contract was read against', () => {
    expect(version).toBe('0.88.2');
  });

  it('caps an Android line height with the same multiplier as the font', () => {
    const attributes = read(
      'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/text/TextAttributes.kt',
    );
    const pixel = read(
      'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/PixelUtil.kt',
    );

    expect(attributes).toContain(
      'PixelUtil.toPixelFromSP(lineHeight, effectiveMaxFontSizeMultiplier)',
    );
    expect(pixel).toContain('min(scaledValue, value * displayMetrics.density * maxFontScale)');
  });

  // React Native 0.88 has no legacy iOS text (RCTTextAttributes.mm): Fabric's attributed
  // text builds the paragraph style, and caps the line height there.
  it('caps an iOS line height with the effective font multiplier', () => {
    const attributes = read(
      'node_modules/react-native/ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTAttributedTextUtils.mm',
    );

    expect(attributes).toContain(
      'textAttributes.lineHeight * RCTEffectiveFontSizeMultiplierFromTextAttributes(textAttributes)',
    );
  });

  it('does not divide a line height down before native sees it', () => {
    const scaling = read('app/rne-theme/text-scaling.ts');
    const leftovers = walk('app').filter((file) => read(file).includes('cappedLineHeight'));

    expect(scaling).not.toContain('/ PixelRatio.getFontScale()');
    expect(leftovers).toEqual([]);
  });
});
