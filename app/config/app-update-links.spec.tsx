/**
 * `appUpdateLinks` is where the update prompt's Update now goes, one link per store. The
 * console can move a listing without a release, field by field, and a field it gets
 * wrong keeps the shipped link, so Update now never opens an empty or broken URL.
 */

import {
  defaultAppUpdateLinks,
  defaultRemoteConfig,
  FeatureFlagContextProvider,
  useRemoteConfig,
} from '@app/config/feature-flags-context';
import { render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const mockAsString = jest.fn();

jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getRemoteConfig', {
    __esModule: true,
    default: () => ({
      defaultConfig: {},
      settings: {},
      ensureInitialized: jest.fn().mockResolvedValue(undefined),
      getValue: (key: string) => ({
        getSource: () => 'remote',
        asString: () => mockAsString(key),
        asBoolean: () => false,
        asNumber: () => 0,
      }),
      fetchAndActivate: jest.fn().mockResolvedValue(true),
    }),
  }),
);

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: 'ZERO' }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { id: 'Main' } } }),
}));

jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => false,
}));

jest.mock('@app/self-custodial/analytics', () => ({
  logSelfCustodialRolloutExposed: jest.fn(),
}));

jest.mock('@app/utils/log-error', () => ({
  logError: jest.fn(),
}));

const LINKS_KEY = 'appUpdateLinks';
const SENTINEL_KEY = 'sparkCompatibleWalletsUrl';
/** Any value that is not the shipped default for the sentinel key. */
const SENTINEL_VALUE = 'https://sentinel.example';

const LinksProbe: React.FC = () => {
  const { appUpdateLinks, sparkCompatibleWalletsUrl } = useRemoteConfig();
  return (
    <>
      <Text testID="links">{JSON.stringify(appUpdateLinks)}</Text>
      <Text testID="sentinel">{sparkCompatibleWalletsUrl}</Text>
    </>
  );
};

/** Waiting for the sentinel proves the remote values committed; only then do the links
 *  say what the fetch made of the console's value. */
const linksFromRemote = async (raw: string) => {
  mockAsString.mockImplementation((key: string) => {
    if (key === LINKS_KEY) return raw;
    if (key === SENTINEL_KEY) return SENTINEL_VALUE;
    return '';
  });
  const view = await render(
    <FeatureFlagContextProvider>
      <LinksProbe />
    </FeatureFlagContextProvider>,
  );
  await waitFor(() => {
    expect(view.getByTestId('sentinel').props.children).toBe(SENTINEL_VALUE);
  });
  return JSON.parse(view.getByTestId('links').props.children);
};

describe('appUpdateLinks remote config', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("ships every store's page", async () => {
    expect(defaultRemoteConfig.appUpdateLinks).toEqual({
      appStore: 'https://apps.apple.com/app/blink-bitcoin-beach-wallet/id1531383905',
      playStore: 'https://play.google.com/store/apps/details?id=com.galoyapp',
      appGallery: 'appmarket://details?id=com.galoyapp',
      zapstore: 'https://zapstore.dev/apps/com.galoyapp',
      obtainium: 'obtainium://add/https://github.com/blinkbitcoin/blink-mobile',
      githubReleases: 'https://github.com/blinkbitcoin/blink-mobile/releases/latest',
    });
  });

  it('follows the console, field by field', async () => {
    const links = await linksFromRemote('{"zapstore":"https://zap.example/blink"}');
    expect(links).toEqual({
      ...defaultAppUpdateLinks,
      zapstore: 'https://zap.example/blink',
    });
  });

  it('keeps the shipped link for a field the console left empty', async () => {
    const links = await linksFromRemote('{"appStore":""}');
    expect(links).toEqual(defaultAppUpdateLinks);
  });

  it('keeps the shipped links for a console value that is not JSON', async () => {
    const links = await linksFromRemote('not json');
    expect(links).toEqual(defaultAppUpdateLinks);
  });
});
