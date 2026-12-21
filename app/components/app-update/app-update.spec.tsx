import { AppUpdate, AppUpdateModal } from '@app/components/app-update/app-update';
import { isUpdateAvailableOrRequired } from '@app/components/app-update/app-update.logic';
import { APP_STORE_LINK, PLAY_STORE_LINK } from '@app/config';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Linking, type Platform } from 'react-native';

const mockUseMobileUpdateQuery = jest.fn();
let mockIsIos = true;
let mockIsSelfCustodial = false;

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMobileUpdateQuery: (...args: unknown[]) => mockUseMobileUpdateQuery(...args),
}));

jest.mock('@app/utils/helper', () => {
  const actual = jest.requireActual('@app/utils/helper');
  return {
    ...actual,
    get isIos() {
      return mockIsIos;
    },
  };
});

jest.mock('@app/components/version', () => {
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  return {
    VersionComponent: () => ReactNs.createElement(RN.Text, null, 'version-component'),
  };
});

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const mobileVersions = [
  {
    __typename: 'MobileVersions',
    platform: 'android',
    currentSupported: 294,
    minSupported: 182,
  },
  {
    __typename: 'MobileVersions',
    platform: 'ios',
    currentSupported: 295,
    minSupported: 182,
  },
];

const OS = 'ios' as Platform['OS'];

describe('testing isUpdateAvailableOrRequired with normal build number', () => {
  it('outdated should return true', () => {
    const buildNumber = 150;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(true);
    expect(result.available).toBe(true);
  });

  it('above minSupported should should return true for available', () => {
    const buildNumber = 200;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(true);
  });

  it('current should return false', () => {
    const buildNumber = 295;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(false);
  });

  it('above should return false', () => {
    const buildNumber = 300;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(false);
  });
});

describe('testing isUpdateAvailableOrRequired with android abi', () => {
  it('outdated should return true', () => {
    const buildNumber = 150 + 10000000;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(true);
    expect(result.available).toBe(true);
  });

  it('above minSupported should should return true for available', () => {
    const buildNumber = 200 + 10000000;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(true);
  });

  it('current should return false', () => {
    const buildNumber = 295 + 20000000;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(false);
  });

  it('above should return false', () => {
    const buildNumber = 300 + 30000000;
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS });
    expect(result.required).toBe(false);
    expect(result.available).toBe(false);
  });
});

loadLocale('en');
const LL = i18nObject('en');

const wrap = (ui: React.ReactElement) => (
  <ThemeProvider>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

// The device-info mock reports build number "1234"; jest runs as iOS.
const versionsFor = (currentSupported: number, minSupported: number) => ({
  data: {
    mobileVersions: [{ platform: 'ios', currentSupported, minSupported }],
  },
});

describe('AppUpdate', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    mockIsIos = true;
    mockUseMobileUpdateQuery.mockReset();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('queries the supported versions without caching', async () => {
    mockUseMobileUpdateQuery.mockReturnValue({ data: undefined });

    await render(wrap(<AppUpdate />));

    expect(mockUseMobileUpdateQuery).toHaveBeenCalledWith({ skip: false, fetchPolicy: 'no-cache' });
  });

  it('does not ask the backend for versions on a self-custodial account', async () => {
    mockIsSelfCustodial = true;
    mockUseMobileUpdateQuery.mockReturnValue({ data: undefined });

    try {
      await render(wrap(<AppUpdate />));
    } finally {
      mockIsSelfCustodial = false;
    }

    expect(mockUseMobileUpdateQuery).toHaveBeenCalledWith({ skip: true, fetchPolicy: 'no-cache' });
  });

  it('renders nothing while the versions are unknown', async () => {
    mockUseMobileUpdateQuery.mockReturnValue({ data: undefined });

    const { queryByText, queryByTestId } = await render(wrap(<AppUpdate />));

    expect(queryByText(LL.HomeScreen.updateAvailable())).toBeNull();
    expect(queryByTestId('modal')).toBeNull();
  });

  it('renders nothing when the build is current', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(versionsFor(1234, 100));

    const { queryByText, queryByTestId } = await render(wrap(<AppUpdate />));

    expect(queryByText(LL.HomeScreen.updateAvailable())).toBeNull();
    expect(queryByTestId('modal')).toBeNull();
  });

  it('offers an optional update that opens the App Store on iOS', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(versionsFor(2000, 100));

    const { getByText, queryByTestId } = await render(wrap(<AppUpdate />));
    await fireEvent.press(getByText(LL.HomeScreen.updateAvailable()));

    expect(queryByTestId('modal')).toBeNull();
    expect(openURL).toHaveBeenCalledWith(APP_STORE_LINK);
  });

  it('opens the Play Store on Android', async () => {
    mockIsIos = false;
    mockUseMobileUpdateQuery.mockReturnValue(versionsFor(2000, 100));

    const { getByText } = await render(wrap(<AppUpdate />));
    await fireEvent.press(getByText(LL.HomeScreen.updateAvailable()));

    expect(openURL).toHaveBeenCalledWith(PLAY_STORE_LINK);
  });

  it('logs instead of throwing when opening the store fails', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(versionsFor(2000, 100));
    const failure = new Error('no store');
    openURL.mockImplementation(() => {
      throw failure;
    });
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    const { getByText } = await render(wrap(<AppUpdate />));
    await fireEvent.press(getByText(LL.HomeScreen.updateAvailable()));
    await Promise.resolve();

    expect(log).toHaveBeenCalledWith({ err: failure }, 'error app link on link');
  });

  it('shows the mandatory update modal when the build is below the minimum', async () => {
    // Only reachable when minSupported exceeds currentSupported; otherwise the
    // optional banner wins because it is checked first.
    mockUseMobileUpdateQuery.mockReturnValue(versionsFor(1000, 2000));

    const { getByText, getByTestId } = await render(wrap(<AppUpdate />));

    expect(getByTestId('modal')).toBeTruthy();
    await fireEvent.press(getByText(LL.AppUpdate.tapHereUpdate()));
    expect(openURL).toHaveBeenCalledWith(APP_STORE_LINK);
  });
});

describe('AppUpdateModal', () => {
  it('renders the mandatory update copy, button and version when visible', async () => {
    const linkUpgrade = jest.fn();

    const { getByText } = await render(
      wrap(<AppUpdateModal isVisible={true} linkUpgrade={linkUpgrade} />),
    );

    expect(getByText(LL.AppUpdate.versionNotSupported())).toBeTruthy();
    expect(getByText(LL.AppUpdate.updateMandatory())).toBeTruthy();
    expect(getByText('version-component')).toBeTruthy();

    await fireEvent.press(getByText(LL.AppUpdate.tapHereUpdate()));
    expect(linkUpgrade).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when hidden', async () => {
    const { queryByText } = await render(
      wrap(<AppUpdateModal isVisible={false} linkUpgrade={jest.fn()} />),
    );

    expect(queryByText(LL.AppUpdate.versionNotSupported())).toBeNull();
  });
});
