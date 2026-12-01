import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

let mockActiveAccountType = 'self-custodial';
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: { type: mockActiveAccountType },
  }),
}));

const mockReset = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ reset: mockReset }),
}));

let mockLightningAddress: string | null = 'satoshi@blink.sv';
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ lightningAddress: mockLightningAddress }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { galoyInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

let mockIsAnonMode = false;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));

const mockUseSettingsScreenQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: (...args: unknown[]) => mockUseSettingsScreenQuery(...args),
}));

let mockCurrentLevel = 'One';
jest.mock('@app/graphql/level-context', () => ({
  AccountLevel: { NonAuth: 'NonAuth', One: 'One' },
  useLevel: () => ({ currentLevel: mockCurrentLevel }),
}));

import { AccountBannerVertical } from '@app/screens/settings-screen/account/banner-vertical';

loadLocale('en');
const LL = i18nObject('en');

const renderBanner = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <AccountBannerVertical />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('AccountBannerVertical (self-custodial)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveAccountType = 'self-custodial';
    mockLightningAddress = 'satoshi@blink.sv';
    mockIsAnonMode = false;
    mockCurrentLevel = 'One';
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });
  });

  it('shows the address bare outside Incognito', async () => {
    const { getByText } = await renderBanner();

    expect(getByText('satoshi@blink.sv')).toBeTruthy();
  });

  /** The settings row and the horizontal banner both label a withheld address; this
   *  screen presenting it as usable is the contradiction the label exists to prevent. */
  it('marks the address disabled in Incognito', async () => {
    mockIsAnonMode = true;

    const { getByText, queryByText } = await renderBanner();

    expect(getByText(`satoshi@blink.sv ${LL.SettingsScreen.addressDisabled()}`)).toBeTruthy();
    expect(queryByText('satoshi@blink.sv')).toBeNull();
  });

  /** Nothing to disable, so the suffix must not appear on its own. */
  it('shows no address line at all in Incognito when none is registered', async () => {
    mockLightningAddress = null;
    mockIsAnonMode = true;

    const { getByText, queryByText } = await renderBanner();

    expect(getByText(LL.SettingsScreen.nonCustodialAccount())).toBeTruthy();
    expect(queryByText(LL.SettingsScreen.addressDisabled(), { exact: false })).toBeNull();
  });
});

describe('AccountBannerVertical (self-custodial, no address)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveAccountType = 'self-custodial';
    mockLightningAddress = null;
    mockIsAnonMode = false;
    mockCurrentLevel = 'One';
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });
  });

  it('takes the avatar letter from the account label and skips the custodial query', async () => {
    const { getByText, queryByText } = await renderBanner();

    const subtitle = LL.SettingsScreen.nonCustodialAccount();
    expect(getByText(subtitle)).toBeTruthy();
    expect(getByText(subtitle.charAt(0))).toBeTruthy();
    expect(queryByText('satoshi@blink.sv')).toBeNull();
    expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: true,
    });
  });

  it('takes the avatar letter from the address when there is one', async () => {
    mockLightningAddress = 'zed@blink.sv';

    const { getByText } = await renderBanner();

    expect(getByText('z')).toBeTruthy();
  });
});

describe('AccountBannerVertical (custodial)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveAccountType = 'custodial';
    mockLightningAddress = null;
    mockIsAnonMode = false;
    mockCurrentLevel = 'One';
    mockUseSettingsScreenQuery.mockReturnValue({
      data: { me: { username: 'alice' } },
      loading: false,
    });
  });

  it('shows a skeleton and nothing else while the settings query loads', async () => {
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: true });

    const { queryByText } = await renderBanner();

    expect(queryByText(LL.AccountScreen.level({ level: 'One' }))).toBeNull();
    expect(queryByText(LL.common.blinkUser())).toBeNull();
  });

  it('queries the settings without skipping for a custodial account', async () => {
    await renderBanner();

    expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: false,
    });
  });

  it('shows the lightning address built from the username and the level', async () => {
    const { getByText } = await renderBanner();

    expect(getByText('alice@blink.sv')).toBeTruthy();
    expect(getByText('a')).toBeTruthy();
    expect(getByText(LL.AccountScreen.level({ level: 'One' }))).toBeTruthy();
  });

  it('falls back to the generic user name when there is no username', async () => {
    mockUseSettingsScreenQuery.mockReturnValue({ data: { me: {} }, loading: false });

    const { getByText } = await renderBanner();

    expect(getByText(LL.common.blinkUser())).toBeTruthy();
    expect(getByText(LL.common.blinkUser().charAt(0))).toBeTruthy();
  });

  it('does nothing on press when the user is logged in', async () => {
    const { getByText } = await renderBanner();

    await fireEvent.press(getByText('alice@blink.sv'));

    expect(mockReset).not.toHaveBeenCalled();
  });

  it('invites a logged-out user to log in and sends them to get started on press', async () => {
    mockCurrentLevel = 'NonAuth';
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });

    const { getByText, queryByText } = await renderBanner();

    const invite = LL.SettingsScreen.logInOrCreateAccount();
    expect(getByText(invite)).toBeTruthy();
    expect(getByText(invite.charAt(0))).toBeTruthy();
    expect(queryByText(LL.common.blinkUser())).toBeNull();

    await fireEvent.press(getByText(invite));

    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'getStarted' }],
    });
  });
});
