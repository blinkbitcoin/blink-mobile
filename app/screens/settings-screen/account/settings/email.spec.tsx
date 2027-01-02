import { dark, light } from '@app/rne-theme/colors';
import { EmailSetting } from '@app/screens/settings-screen/account/settings/email';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

type LoginMethods = {
  loading: boolean;
  email?: string;
  emailVerified: boolean;
  bothEmailAndPhoneVerified: boolean;
};

const mockNavigate = jest.fn();
const mockEmailDelete = jest.fn();
const mockUpdateCurrentProfile = jest.fn();
const mockPromptReverification = jest.fn();
const mockToastShow = jest.fn();
let mockLoginMethods: LoginMethods;
let mockDeleteLoading = false;
let mockReverifying = false;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserEmailDeleteMutation: () => [mockEmailDelete, { loading: mockDeleteLoading }],
}));

jest.mock('@app/hooks/use-email-reverification', () => ({
  useEmailReverification: () => ({
    promptReverification: mockPromptReverification,
    spinner: mockReverifying,
  }),
}));

jest.mock('@app/hooks/use-save-session-profile', () => ({
  useSaveSessionProfile: () => ({ updateCurrentProfile: mockUpdateCurrentProfile }),
}));

jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => mockLoginMethods,
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

const mockLL = {
  common: {
    cancel: () => 'Cancel',
    error: () => 'Error',
    yes: () => 'Yes',
  },
  AccountScreen: {
    removeEmail: () => 'Remove email',
    emailUnverified: () => 'Your email is unverified',
    deleteEmailPromptTitle: () => 'Delete email?',
    deleteEmailPromptContent: () => 'Your email will be removed',
    emailDeletedSuccessfully: () => 'Email deleted',
    tapToAddEmail: () => 'Tap to add email',
    unverifiedEmail: () => 'Unverified email',
  },
};

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const renderEmail = async () =>
  render(
    <ThemeProvider theme={theme}>
      <EmailSetting />
    </ThemeProvider>,
  );

const verifiedBoth: LoginMethods = {
  loading: false,
  email: 'a@b.com',
  emailVerified: true,
  bothEmailAndPhoneVerified: true,
};

const lastAlert = (spy: jest.SpyInstance) => {
  const call = spy.mock.calls[spy.mock.calls.length - 1];
  return {
    title: call[0] as string,
    message: call[1] as string,
    buttons: call[2] as AlertButton[] | undefined,
  };
};

describe('EmailSetting', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockDeleteLoading = false;
    mockReverifying = false;
    mockLoginMethods = verifiedBoth;
    mockEmailDelete.mockResolvedValue({});
    mockUpdateCurrentProfile.mockResolvedValue(undefined);
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('renders a skeleton instead of the row while login methods load', async () => {
    mockLoginMethods = { ...verifiedBoth, loading: true };
    await renderEmail();

    expect(screen.queryByText('a@b.com')).toBeNull();
    expect(screen.queryByTestId('a@b.com')).toBeNull();
  });

  it('renders a spinner while the email is being deleted', async () => {
    mockDeleteLoading = true;
    await renderEmail();

    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    expect(screen.queryByText('a@b.com')).toBeNull();
  });

  it('renders a spinner while reverification is in progress', async () => {
    mockReverifying = true;
    await renderEmail();

    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    expect(screen.queryByText('a@b.com')).toBeNull();
  });

  describe('without an email', () => {
    beforeEach(() => {
      mockLoginMethods = {
        loading: false,
        email: undefined,
        emailVerified: false,
        bothEmailAndPhoneVerified: false,
      };
    });

    it('invites the user to add one, with the email icon and a caret', async () => {
      await renderEmail();

      expect(screen.getByText('Tap to add email')).toBeTruthy();
      expect(screen.getByTestId('icon-email-add')).toBeTruthy();
      expect(screen.getByTestId('icon-caret-right')).toBeTruthy();
    });

    it('navigates to email registration when the row is pressed', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('Tap to add email'));

      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationInitiate');
    });

    it('navigates to email registration when the caret is pressed', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('Tap to add email-right'));

      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationInitiate');
      expect(mockPromptReverification).not.toHaveBeenCalled();
    });
  });

  describe('with an unverified email', () => {
    beforeEach(() => {
      mockLoginMethods = {
        loading: false,
        email: 'a@b.com',
        emailVerified: false,
        bothEmailAndPhoneVerified: false,
      };
    });

    it('shows the unverified label and a refresh icon', async () => {
      await renderEmail();

      expect(screen.getByText('Unverified email')).toBeTruthy();
      expect(screen.queryByText('a@b.com')).toBeNull();
      expect(screen.getByTestId('icon-refresh')).toBeTruthy();
      expect(screen.queryByTestId('icon-close')).toBeNull();
    });

    it('does nothing when the row itself is pressed', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('Unverified email'));

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockPromptReverification).not.toHaveBeenCalled();
    });

    it('prompts reverification of that email when the refresh icon is pressed', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('Unverified email-right'));

      expect(mockPromptReverification).toHaveBeenCalledWith('a@b.com');
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });

  describe('with a verified email and no verified phone', () => {
    beforeEach(() => {
      mockLoginMethods = { ...verifiedBoth, bothEmailAndPhoneVerified: false };
    });

    it('shows the address with no right icon', async () => {
      await renderEmail();

      expect(screen.getByText('a@b.com')).toBeTruthy();
      expect(screen.queryByTestId('icon-close')).toBeNull();
      expect(screen.queryByTestId('icon-refresh')).toBeNull();
      expect(screen.queryByTestId('icon-caret-right')).toBeNull();
    });

    it('does nothing when the right side is pressed, since the email is the only login', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockPromptReverification).not.toHaveBeenCalled();
    });
  });

  describe('with both a verified email and phone', () => {
    it('shows the address with a close icon', async () => {
      await renderEmail();

      expect(screen.getByText('a@b.com')).toBeTruthy();
      expect(screen.getByTestId('icon-close')).toBeTruthy();
    });

    it('asks for confirmation before deleting the email', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      const alert = lastAlert(alertSpy);
      expect(alert.title).toBe('Delete email?');
      expect(alert.message).toBe('Your email will be removed');
      expect(alert.buttons?.map((b) => b.text)).toEqual(['Cancel', 'Yes']);
      expect(mockEmailDelete).not.toHaveBeenCalled();
    });

    it('does not delete when the user cancels', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      expect(lastAlert(alertSpy).buttons?.[0].onPress?.()).toBeUndefined();
      expect(mockEmailDelete).not.toHaveBeenCalled();
    });

    it('deletes the email, refreshes the profile and shows a success toast on confirm', async () => {
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      await act(async () => {
        await lastAlert(alertSpy).buttons?.[1].onPress?.();
      });

      expect(mockEmailDelete).toHaveBeenCalledTimes(1);
      expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith({
        type: 'success',
        message: 'Email deleted',
        LL: mockLL,
      });
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it('shows the error message in an alert when deleting fails', async () => {
      mockEmailDelete.mockRejectedValue(new Error('network down'));
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      await act(async () => {
        await lastAlert(alertSpy).buttons?.[1].onPress?.();
      });

      expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenLastCalledWith('Error', 'network down');
    });

    it('shows an empty error message when the failure is not an Error', async () => {
      mockEmailDelete.mockResolvedValue({});
      mockUpdateCurrentProfile.mockRejectedValue('nope');
      await renderEmail();
      await fireEvent.press(screen.getByTestId('a@b.com-right'));

      await act(async () => {
        await lastAlert(alertSpy).buttons?.[1].onPress?.();
      });

      expect(mockEmailDelete).toHaveBeenCalledTimes(1);
      expect(mockToastShow).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenLastCalledWith('Error', '');
    });
  });
});
