import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ProfileScreen } from '@app/screens/settings-screen/account/multi-account/profile';
import { AccountType, DefaultAccountId } from '@app/types/wallet';
import { CommonActions } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
const mockDispatch = jest.fn();
const mockReset = jest.fn();
const mockSaveToken = jest.fn();
const mockLogout = jest.fn();
const mockSetActiveAccountId = jest.fn();
const mockToastShow = jest.fn();
const mockSetAppUnlocked = jest.fn();
const mockSetAppLocked = jest.fn();

type MockAccount = { id: string; type: AccountType };
let mockAccounts: MockAccount[] = [];
let mockActiveAccount: MockAccount | undefined;

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    dispatch: mockDispatch,
    reset: mockReset,
    popTo: mockPopTo,
  }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ saveToken: mockSaveToken }),
}));

jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

/** The profile reaches the logout route, which reads the lock flag from this context and
 *  pulls in native boot code with it. */
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({
    setAppUnlocked: mockSetAppUnlocked,
    setAppLocked: mockSetAppLocked,
  }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    accounts: mockAccounts,
    activeAccount: mockActiveAccount,
    setActiveAccountId: mockSetActiveAccountId,
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (args: unknown) => mockToastShow(args),
}));

const custodialActive: MockAccount = {
  id: 'custodial-default',
  type: AccountType.Custodial,
};
const selfCustodial: MockAccount = { id: 'sc-1', type: AccountType.SelfCustodial };

const baseProps: ProfileProps = {
  identifier: 'alice',
  token: 'token-a',
  selected: true,
  lnAddressHostname: 'blink.sv',
};

const renderProfile = async (props: Partial<ProfileProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <ProfileScreen {...baseProps} {...props} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const deferred = () => {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe('ProfileScreen', () => {
  let LL: ReturnType<typeof i18nObject>;

  const confirmLogout = async () => {
    await fireEvent.press(screen.getByTestId('close'));
    await act(async () => {
      await fireEvent.press(screen.getByText(LL.common.confirm()));
    });
  };

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    jest.clearAllMocks();
    mockAccounts = [custodialActive];
    mockActiveAccount = custodialActive;
    mockSaveToken.mockResolvedValue(undefined);
    mockLogout.mockResolvedValue(undefined);
  });

  describe('rendering', () => {
    it('shows the bare identifier and the custodial label', async () => {
      await renderProfile();

      expect(screen.getByText('alice')).toBeTruthy();
      expect(screen.getByText(LL.AccountTypeSelectionScreen.custodialLabel())).toBeTruthy();
      expect(screen.getByTestId(LL.AccountScreen.switchAccount())).toBeTruthy();
    });

    it('shows the lightning address when the profile has a username', async () => {
      await renderProfile({ hasUsername: true });

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
    });

    it('marks the profile with a check icon when selected and custodial is active', async () => {
      await renderProfile({ isFirstItem: true });

      expect(screen.getByTestId('icon-check-circle')).toBeTruthy();
    });

    it('shows no check icon for a profile that is not selected', async () => {
      await renderProfile({ selected: false });

      expect(screen.queryByTestId('icon-check-circle')).toBeNull();
    });

    it('does not mark a selected profile active while a self-custodial account is active', async () => {
      mockActiveAccount = selfCustodial;

      await renderProfile();

      expect(screen.queryByTestId('icon-check-circle')).toBeNull();
    });

    it('does not mark a selected profile active when there is no active account', async () => {
      mockActiveAccount = undefined;

      await renderProfile();

      expect(screen.queryByTestId('icon-check-circle')).toBeNull();
    });

    it('keeps the logout modal hidden until the close button is pressed', async () => {
      await renderProfile();

      expect(screen.queryByText(LL.ProfileScreen.fromThisDevice())).toBeNull();

      await fireEvent.press(screen.getByTestId('close'));

      expect(screen.getByText(LL.common.logout())).toBeTruthy();
      expect(screen.getByText(LL.ProfileScreen.fromThisDevice())).toBeTruthy();
      expect(screen.getAllByText('alice')).toHaveLength(2);
    });

    it('shows the lightning address in the logout modal when the profile has a username', async () => {
      await renderProfile({ hasUsername: true });

      await fireEvent.press(screen.getByTestId('close'));

      expect(screen.getAllByText('alice@blink.sv')).toHaveLength(2);
    });

    it('closes the logout modal on cancel', async () => {
      await renderProfile();
      await fireEvent.press(screen.getByTestId('close'));

      await fireEvent.press(screen.getByText(LL.common.cancel()));

      expect(screen.queryByText(LL.ProfileScreen.fromThisDevice())).toBeNull();
      expect(mockLogout).not.toHaveBeenCalled();
    });

    it('closes the logout modal on backdrop press', async () => {
      await renderProfile();
      await fireEvent.press(screen.getByTestId('close'));

      await fireEvent.press(screen.getByTestId('backdrop'));

      expect(screen.queryByText(LL.ProfileScreen.fromThisDevice())).toBeNull();
    });
  });

  describe('switching profile', () => {
    it("saves this profile's token, activates custodial, toasts and navigates home", async () => {
      await renderProfile({ selected: false, token: 'token-b' });

      await act(async () => {
        await fireEvent.press(screen.getByTestId(LL.AccountScreen.switchAccount()));
      });

      expect(mockSaveToken).toHaveBeenCalledWith('token-b');
      expect(mockSetActiveAccountId).toHaveBeenCalledWith(DefaultAccountId.Custodial);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
          message: LL.ProfileScreen.switchAccount(),
        }),
      );
      expect(mockPopTo).toHaveBeenCalledWith('Primary');
    });

    it('shows the please-wait overlay while the token is being saved', async () => {
      const save = deferred();
      mockSaveToken.mockReturnValue(save.promise);
      await renderProfile();

      // The press resolves only once the switch does, which waits on the save:
      // start it without awaiting, and let its act() settle before asserting.
      const pressed = fireEvent.press(screen.getByTestId(LL.AccountScreen.switchAccount()));
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });

      expect(screen.getByText(LL.AccountScreen.pleaseWait())).toBeTruthy();
      expect(mockSetActiveAccountId).not.toHaveBeenCalled();

      await act(async () => {
        save.resolve();
        await pressed;
      });

      await waitFor(() => expect(screen.queryByText(LL.AccountScreen.pleaseWait())).toBeNull());
    });
  });

  describe('logging out', () => {
    it('removes an inactive profile without changing the active account', async () => {
      await renderProfile({ selected: false, nextProfileToken: 'token-b' });

      await confirmLogout();

      expect(mockLogout).toHaveBeenCalledWith({ stateToDefault: false, token: 'token-a' });
      expect(mockNavigate).toHaveBeenCalledWith('Primary');
      expect(mockSaveToken).not.toHaveBeenCalled();
      expect(mockSetActiveAccountId).not.toHaveBeenCalled();
      expect(screen.queryByText(LL.ProfileScreen.fromThisDevice())).toBeNull();
    });

    it('switches to the next custodial profile when the active one is removed', async () => {
      await renderProfile({ nextProfileToken: 'token-b', identifier: 'alice' });

      await confirmLogout();

      expect(mockLogout).toHaveBeenCalledWith({ stateToDefault: false, token: 'token-a' });
      expect(mockSaveToken).toHaveBeenCalledWith('token-b');
      expect(mockSetActiveAccountId).toHaveBeenCalledWith(DefaultAccountId.Custodial);
      expect(mockPopTo).toHaveBeenCalledWith('Primary');
      expect(mockToastShow).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ message: LL.ProfileScreen.switchAccount() }),
      );
      expect(mockToastShow).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          type: 'success',
          message: LL.ProfileScreen.removedAccount({ identifier: 'alice' }),
        }),
      );
    });

    it('falls back to the self-custodial account when no other custodial profile exists', async () => {
      mockAccounts = [custodialActive, selfCustodial];
      await renderProfile();

      await confirmLogout();

      expect(mockSetActiveAccountId).toHaveBeenCalledWith('sc-1');
      expect(mockSaveToken).toHaveBeenCalledWith('');
      expect(mockDispatch).toHaveBeenCalledWith(
        CommonActions.reset({ index: 0, routes: [{ name: 'Primary' }] }),
      );
      expect(mockLogout).toHaveBeenCalledWith({ stateToDefault: false, token: 'token-a' });
      expect(mockReset).not.toHaveBeenCalled();
    });

    it('swallows a failing background logout after falling back to self-custodial', async () => {
      mockAccounts = [custodialActive, selfCustodial];
      mockLogout.mockRejectedValue(new Error('network down'));
      await renderProfile();

      await confirmLogout();

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockLogout).toHaveBeenCalledTimes(1);
    });

    it('fully logs out and resets to getStarted when it was the only account and the lock went', async () => {
      mockLogout.mockResolvedValue({ isAppLockKept: false });
      await renderProfile();

      await confirmLogout();

      expect(mockLogout).toHaveBeenCalledWith(undefined);
      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: 'getStarted' }],
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('returns to the gate with the lock raised when the full logout kept the lock', async () => {
      mockLogout.mockResolvedValue({ isAppLockKept: true });
      await renderProfile();

      await confirmLogout();

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: 'authenticationCheck' }],
      });
      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
    });

    it('shows a spinner instead of the close button while logout is in flight', async () => {
      const logout = deferred();
      mockLogout.mockReturnValue(logout.promise);
      await renderProfile({ selected: false });

      await fireEvent.press(screen.getByTestId('close'));
      await fireEvent.press(screen.getByText(LL.common.confirm()));

      await waitFor(() => expect(screen.queryByTestId('close')).toBeNull());

      await act(async () => {
        logout.resolve();
      });

      await waitFor(() => expect(screen.getByTestId('close')).toBeTruthy());
    });
  });
});
