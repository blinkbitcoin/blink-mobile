import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from '@jest/globals';

const REPO_ROOT = join(__dirname, '..', '..');
const mainApplication = readFileSync(
  join(REPO_ROOT, 'android/app/src/main/java/com/galoyapp/MainApplication.kt'),
  'utf8',
);

/**
 * Android crashed when a payment of another account opened from a closed app
 * (facebook/react-native#60018). Drop this with the flag, once React Native has the fix.
 */
describe('Android view preallocation', () => {
  it('is turned off', () => {
    expect(mainApplication).toMatch(
      /^ {2}override fun disableViewPreallocationAndroid\(\): Boolean = true$/m,
    );
  });

  it('is turned off after React Native sets its own flags', () => {
    expect(mainApplication).toMatch(
      /^ {4}loadReactNative\(this\)$[\s\S]*^ {4}(?:val \w+ = )?ReactNativeFeatureFlags\.dangerouslyForceOverride\(AppFeatureFlags\(\)\)$/m,
    );
  });
});
