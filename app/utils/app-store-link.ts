import type { AppUpdateLinks } from '@app/config/feature-flags-context';
import type { Platform } from 'react-native';

/** The package names Android reports as the installer of the app, for the stores that
 *  list Blink. */
export const AndroidInstaller = {
  PlayStore: 'com.android.vending',
  AppGallery: 'com.huawei.appmarket',
  Zapstore: 'dev.zapstore.app',
  /** Also its `.fdroid` and `.debug` builds, hence a prefix: Obtainium recognises its
   *  own installs the same way. An install made while it pretends to be Google Play
   *  reports Google Play, and updates from there. */
  Obtainium: 'dev.imranr.obtainium',
} as const;

/**
 * Where the app updates from: the store that installed it, so an update lands where the
 * user already gets them. iOS has the App Store alone. An Android install from no known
 * store is an APK taken from the releases, so it updates from the releases.
 */
export const updateLinkFor = ({
  os,
  installer,
  links,
}: {
  os: Platform['OS'];
  installer: string | null | undefined;
  links: AppUpdateLinks;
}): string => {
  if (os === 'ios') return links.appStore;
  if (installer === AndroidInstaller.PlayStore) return links.playStore;
  if (installer === AndroidInstaller.Zapstore) return links.zapstore;
  if (installer === AndroidInstaller.AppGallery) return links.appGallery;
  if (installer?.startsWith(AndroidInstaller.Obtainium)) return links.obtainium;
  return links.githubReleases;
};

/**
 * Where Update now goes when the store's link does not open: a store app uninstalled
 * after it installed Blink leaves its scheme with nothing to answer it. Android falls
 * back on the releases, which a browser always opens; iOS has nowhere else to go.
 */
export const updateFallbackLinkFor = ({
  os,
  primary,
  links,
}: {
  os: Platform['OS'];
  primary: string;
  links: AppUpdateLinks;
}): string | null =>
  os === 'android' && primary !== links.githubReleases ? links.githubReleases : null;
