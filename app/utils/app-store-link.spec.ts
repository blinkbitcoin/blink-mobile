import type { AppUpdateLinks } from '@app/config/feature-flags-context';
import { AndroidInstaller, updateFallbackLinkFor, updateLinkFor } from '@app/utils/app-store-link';
import { it } from '@jest/globals';

/** Not the shipped links: the routing reads whatever the remote config hands it. */
const links: AppUpdateLinks = {
  appStore: 'https://apps.example/blink',
  playStore: 'https://play.example/blink',
  appGallery: 'appmarket://example/blink',
  zapstore: 'https://zap.example/blink',
  obtainium: 'obtainium://example/blink',
  githubReleases: 'https://releases.example/blink',
};

describe('updateLinkFor', () => {
  it('sends iOS to the App Store whatever the installer', async () => {
    expect(updateLinkFor({ os: 'ios', installer: AndroidInstaller.Zapstore, links })).toBe(
      links.appStore,
    );
  });

  it.each([
    ['com.android.vending', links.playStore],
    ['dev.zapstore.app', links.zapstore],
    ['com.huawei.appmarket', links.appGallery],
    ['dev.imranr.obtainium', links.obtainium],
    ['dev.imranr.obtainium.fdroid', links.obtainium],
  ])('sends an Android install from %s to its store', (installer, link) => {
    expect(updateLinkFor({ os: 'android', installer, links })).toBe(link);
  });

  it.each([null, undefined, '', 'com.google.android.packageinstaller'])(
    'sends an Android install from no known store (%p) to the GitHub releases',
    (installer) => {
      expect(updateLinkFor({ os: 'android', installer, links })).toBe(links.githubReleases);
    },
  );
});

describe('updateFallbackLinkFor', () => {
  it('falls back on the releases when an Android store link does not open', async () => {
    expect(updateFallbackLinkFor({ os: 'android', primary: links.appGallery, links })).toBe(
      links.githubReleases,
    );
  });

  it('has no fallback once the releases themselves did not open', async () => {
    expect(
      updateFallbackLinkFor({ os: 'android', primary: links.githubReleases, links }),
    ).toBeNull();
  });

  it('has no fallback on iOS', async () => {
    expect(updateFallbackLinkFor({ os: 'ios', primary: links.appStore, links })).toBeNull();
  });
});
