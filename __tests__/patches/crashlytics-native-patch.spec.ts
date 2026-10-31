import fs from 'node:fs';
import path from 'node:path';

/**
 * The Incognito guarantee for native crashes rests on a patch to RNFB Crashlytics, which
 * the JS mocks cannot see: upstream's setCrashlyticsCollectionEnabled only stores a
 * preference the SDK picks up at the next launch, and its iOS log writes whatever the
 * switch says. This pins the patch to the installed version (pnpm applies it by the
 * version in its patchedDependencies key, so a bump that leaves it behind would drop it)
 * and to what it does. Ported from main's 23.3.1 patch-package patch to 26.4.2, where the
 * Android module is NativeRNFBTurboCrashlytics and the iOS one RNFBCrashlyticsModule.mm.
 */

const ROOT = path.resolve(__dirname, '../..');
const { version } = JSON.parse(
  fs.readFileSync(require.resolve('@react-native-firebase/crashlytics/package.json'), 'utf8'),
) as { version: string };
const PATCH = path.join(ROOT, 'patches', `@react-native-firebase__crashlytics@${version}.patch`);

/** The lines a patch adds to one file, without their "+" marks. */
const addedLines = (patch: string, fileSuffix: string): string[] => {
  const section = patch
    .split(/^diff --git /m)
    .find((part) => part.split('\n')[0].endsWith(fileSuffix));
  if (!section) return [];
  return section
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1).trim());
};

describe('the RNFB Crashlytics native patch', () => {
  const patch = fs.existsSync(PATCH) ? fs.readFileSync(PATCH, 'utf8') : '';

  it('exists for the installed version', () => {
    expect(patch).not.toBe('');
  });

  it('hands the switch to the Android SDK in this process', () => {
    const added = addedLines(patch, 'NativeRNFBTurboCrashlytics.java').join(' ');

    expect(added).toContain('FirebaseCrashlytics.getInstance()');
    expect(added).toContain(
      '.setCrashlyticsCollectionEnabled( ReactNativeFirebaseCrashlyticsInitProvider.isCrashlyticsCollectionEnabled());',
    );
  });

  it('hands the switch to the iOS SDK at once', () => {
    const added = addedLines(patch, 'RNFBCrashlyticsModule.mm').join(' ');

    expect(added).toContain(
      'setCrashlyticsCollectionEnabled:[RNFBCrashlyticsInitProvider isCrashlyticsCollectionEnabled]];',
    );
  });

  it('gates both iOS log methods on the switch, as Android does', () => {
    const added = addedLines(patch, 'RNFBCrashlyticsModule.mm');
    const gates = added.filter(
      (line) => line === 'if ([RNFBCrashlyticsInitProvider isCrashlyticsCollectionEnabled]) {',
    );

    expect(added).toContain(
      "// blink: gated like Android's log, so nothing is written while collection is off.",
    );
    expect(gates).toHaveLength(2);
  });
});
