import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import { useAppUpdateStatus } from '@app/components/app-update/use-app-update-status';
import { type AppUpdateLinks, defaultAppUpdateLinks } from '@app/config/feature-flags-context';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { getInstallerPackageNameSync } from 'react-native-device-info';

const mockUseMobileUpdateQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMobileUpdateQuery: (options: unknown) => mockUseMobileUpdateQuery(options),
}));

/** Links the console set, none of them the shipped ones. */
const consoleLinks: AppUpdateLinks = {
  appStore: 'https://apps.example/blink',
  playStore: 'https://play.example/blink',
  appGallery: 'appmarket://example/blink',
  zapstore: 'https://zap.example/blink',
  obtainium: 'obtainium://example/blink',
  githubReleases: 'https://releases.example/blink',
};
let mockLinks: AppUpdateLinks = consoleLinks;
jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ appUpdateLinks: mockLinks }),
}));

/** The device-info mock reports build 1234. */
const versions = (currentSupported: number, minSupported: number) => ({
  data: {
    mobileVersions: [
      { platform: 'ios', currentSupported, minSupported },
      { platform: 'android', currentSupported, minSupported },
    ],
  },
});

const originalOS = Platform.OS;
const setOS = (os: typeof Platform.OS) =>
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });

const openStore = async () => {
  const { result } = await renderHook(() => useAppUpdateStatus());
  await act(async () => result.current.openStore());
};

beforeEach(() => {
  jest.clearAllMocks();
  mockLinks = consoleLinks;
  mockUseMobileUpdateQuery.mockReturnValue(versions(1300, 1000));
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  setOS(originalOS);
  jest.restoreAllMocks();
});

describe('useAppUpdateStatus', () => {
  it.each([
    [versions(1234, 1000), UpdatePrompt.None],
    [versions(1300, 1000), UpdatePrompt.Optional],
    [versions(1300, 1250), UpdatePrompt.Mandatory],
    [{ data: undefined }, UpdatePrompt.None],
  ])('reads the prompt from the supported builds (%#)', async (query, prompt) => {
    mockUseMobileUpdateQuery.mockReturnValue(query);
    const { result } = await renderHook(() => useAppUpdateStatus());
    expect(result.current.prompt).toBe(prompt);
  });

  it('asks the server on every mount, never the cache', async () => {
    await renderHook(() => useAppUpdateStatus());
    expect(mockUseMobileUpdateQuery).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
  });

  it('opens the App Store link the remote config holds', async () => {
    setOS('ios');
    await openStore();
    expect(Linking.openURL).toHaveBeenCalledWith(consoleLinks.appStore);
  });

  it('ships the store pages as defaults for a console that set none', async () => {
    setOS('ios');
    mockLinks = defaultAppUpdateLinks;
    await openStore();
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://apps.apple.com/app/blink-bitcoin-beach-wallet/id1531383905',
    );
  });

  it("opens the installing store's remote link on Android", async () => {
    setOS('android');
    jest.mocked(getInstallerPackageNameSync).mockReturnValueOnce('dev.zapstore.app');
    await openStore();
    expect(Linking.openURL).toHaveBeenCalledWith(consoleLinks.zapstore);
  });

  it("falls back on the releases when the store's app is gone", async () => {
    setOS('android');
    jest.mocked(getInstallerPackageNameSync).mockReturnValueOnce('com.huawei.appmarket');
    jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error('No activity found'))
      .mockResolvedValue(undefined);
    await openStore();
    expect(Linking.openURL).toHaveBeenNthCalledWith(1, consoleLinks.appGallery);
    expect(Linking.openURL).toHaveBeenNthCalledWith(2, consoleLinks.githubReleases);
  });

  it('tries the App Store once on iOS', async () => {
    setOS('ios');
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('Cannot open'));
    await openStore();
    expect(Linking.openURL).toHaveBeenCalledTimes(1);
  });
});
