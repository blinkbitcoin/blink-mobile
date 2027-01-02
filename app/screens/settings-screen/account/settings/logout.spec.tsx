import { dark, light } from '@app/rne-theme/colors';
import { LogOut } from '@app/screens/settings-screen/account/settings/logout';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

type LoginMethods = {
  phone?: string;
  email?: string;
  emailVerified: boolean;
  bothEmailAndPhoneVerified: boolean;
};

const mockLogout = jest.fn();
const mockRouteAfterLogout = jest.fn();
let mockLoginMethods: LoginMethods;

jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

jest.mock('@app/hooks/use-logout-and-route', () => ({
  useLogoutAndRoute: () => ({ routeAfterLogout: mockRouteAfterLogout }),
}));

jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => mockLoginMethods,
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        cancel: () => 'Cancel',
        loggedOut: () => 'Logged out',
        ok: () => 'OK',
      },
      AccountScreen: {
        IUnderstand: () => 'I understand',
        logOutAndDeleteLocalData: () => 'Log out',
        logoutAlertTitle: () => 'Log out?',
        logoutAlertContentPhoneEmail: ({
          phoneNumber,
          email,
        }: {
          phoneNumber: string;
          email: string;
        }) => `phone ${phoneNumber} and email ${email}`,
        logoutAlertContentEmail: ({ email }: { email: string }) => `email ${email}`,
        logoutAlertContentPhone: ({ phoneNumber }: { phoneNumber: string }) =>
          `phone ${phoneNumber}`,
      },
    },
  }),
}));

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const renderLogOut = async () =>
  render(
    <ThemeProvider theme={theme}>
      <LogOut />
    </ThemeProvider>,
  );

const pressLogOut = async () => fireEvent.press(screen.getByText('Log out'));

const lastAlert = (spy: jest.SpyInstance) => {
  const call = spy.mock.calls[spy.mock.calls.length - 1];
  return {
    title: call[0] as string,
    message: call[1] as string | undefined,
    buttons: call[2] as AlertButton[],
  };
};

describe('LogOut', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockLogout.mockResolvedValue({ isAppLockKept: false });
    mockLoginMethods = {
      phone: '+50370000000',
      email: 'a@b.com',
      emailVerified: true,
      bothEmailAndPhoneVerified: true,
    };
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('renders the log out button', async () => {
    await renderLogOut();

    expect(screen.getByTestId('Log out')).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('mentions both phone and email when both are verified', async () => {
    await renderLogOut();
    await pressLogOut();

    const alert = lastAlert(alertSpy);
    expect(alert.title).toBe('Log out?');
    expect(alert.message).toBe('phone +50370000000 and email a@b.com');
    expect(alert.buttons.map((b) => b.text)).toEqual(['Cancel', 'I understand']);
    expect(alert.buttons[0].style).toBe('cancel');
    expect(alert.buttons[0].onPress).toBeUndefined();
  });

  it('mentions only the email when only the email is verified', async () => {
    mockLoginMethods = {
      phone: undefined,
      email: 'a@b.com',
      emailVerified: true,
      bothEmailAndPhoneVerified: false,
    };
    await renderLogOut();
    await pressLogOut();

    expect(lastAlert(alertSpy).message).toBe('email a@b.com');
  });

  it('mentions only the phone when the email is present but unverified', async () => {
    mockLoginMethods = {
      phone: '+50370000000',
      email: 'a@b.com',
      emailVerified: false,
      bothEmailAndPhoneVerified: false,
    };
    await renderLogOut();
    await pressLogOut();

    expect(lastAlert(alertSpy).message).toBe('phone +50370000000');
  });

  it('mentions only the phone when there is no email', async () => {
    mockLoginMethods = {
      phone: '+50370000000',
      email: undefined,
      emailVerified: false,
      bothEmailAndPhoneVerified: false,
    };
    await renderLogOut();
    await pressLogOut();

    expect(lastAlert(alertSpy).message).toBe('phone +50370000000');
  });

  it('logs an error and shows no message when neither phone nor email is verified', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockLoginMethods = {
      phone: undefined,
      email: undefined,
      emailVerified: false,
      bothEmailAndPhoneVerified: false,
    };
    await renderLogOut();
    await pressLogOut();

    expect(errorSpy).toHaveBeenCalledWith(
      'Phone and email both not verified - Impossible to reach',
    );
    expect(lastAlert(alertSpy).message).toBeUndefined();
    errorSpy.mockRestore();
  });

  it('logs out and confirms when the user accepts, routing only once the farewell is acknowledged', async () => {
    await renderLogOut();
    await pressLogOut();
    const { buttons } = lastAlert(alertSpy);

    await act(async () => {
      await buttons[1].onPress?.();
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
    const confirmation = lastAlert(alertSpy);
    expect(confirmation.title).toBe('Logged out');
    expect(confirmation.message).toBe('');
    expect(confirmation.buttons).toHaveLength(1);
    expect(confirmation.buttons[0].text).toBe('OK');
    expect(mockRouteAfterLogout).not.toHaveBeenCalled();

    await act(async () => {
      await confirmation.buttons[0].onPress?.();
    });

    expect(mockRouteAfterLogout).toHaveBeenCalledWith(false);
  });

  it('does not route when logout rejects', async () => {
    mockLogout.mockRejectedValue(new Error('boom'));
    await renderLogOut();
    await pressLogOut();
    const { buttons } = lastAlert(alertSpy);

    await expect(buttons[1].onPress?.()).rejects.toThrow('boom');

    expect(mockRouteAfterLogout).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  /** Presses the button labelled `label` on the alert raised `call`-th (0-based). */
  const pressAlertButton = async (call: number, label: string) => {
    const buttons = alertSpy.mock.calls[call]?.[2] as AlertButton[] | undefined;
    const button = buttons?.find((candidate) => candidate.text === label);
    await act(async () => {
      await button?.onPress?.();
    });
  };

  it('asks for confirmation before signing out', async () => {
    await renderLogOut();

    await pressLogOut();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(lastAlert(alertSpy).title).toBe('Log out?');
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('signs out of nothing when the confirmation is cancelled', async () => {
    await renderLogOut();
    await pressLogOut();

    await pressAlertButton(0, 'Cancel');

    expect(mockLogout).not.toHaveBeenCalled();
  });

  /**
   * The route is the logout's to decide, not this screen's: a lock kept because the device
   * still stores a wallet is owed an answer, and resetting straight to the landing screen
   * from here is what used to walk that lock away.
   */
  it("leaves the way out to the shared logout route, carrying the logout's answer", async () => {
    mockLogout.mockResolvedValue({ isAppLockKept: true });
    await renderLogOut();
    await pressLogOut();

    await pressAlertButton(0, 'I understand');
    await pressAlertButton(1, 'OK');

    expect(mockRouteAfterLogout).toHaveBeenCalledWith(true);
  });

  it('passes a dropped lock through as well', async () => {
    mockLogout.mockResolvedValue({ isAppLockKept: false });
    await renderLogOut();
    await pressLogOut();

    await pressAlertButton(0, 'I understand');
    await pressAlertButton(1, 'OK');

    expect(mockRouteAfterLogout).toHaveBeenCalledWith(false);
  });

  /**
   * The gate raises a biometric prompt the moment it opens, so an alert left to fire over
   * it would cover the only thing the user can answer. The farewell is acknowledged first
   * and the route is taken from its own callback.
   */
  it('says goodbye before routing, never after', async () => {
    await renderLogOut();
    await pressLogOut();

    await pressAlertButton(0, 'I understand');

    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(lastAlert(alertSpy).title).toBe('Logged out');
    expect(mockRouteAfterLogout).not.toHaveBeenCalled();

    await pressAlertButton(1, 'OK');

    expect(mockRouteAfterLogout).toHaveBeenCalledTimes(1);
  });
});
