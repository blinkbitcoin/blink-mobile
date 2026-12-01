import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { dark, light } from '@app/rne-theme/colors';
import { PhoneSetting } from '@app/screens/settings-screen/account/settings/phone';
import { toastShow } from '@app/utils/toast';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

const mockNavigate = jest.fn();
const mockPhoneDelete = jest.fn();
const mockUpdateCurrentProfile = jest.fn();

let mockLoginMethods = {
  loading: false,
  phone: '+50365055539' as string | null | undefined,
  emailVerified: true,
  phoneVerified: true,
};
let mockPhoneDeleteLoading = false;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserPhoneDeleteMutation: () => [mockPhoneDelete, { loading: mockPhoneDeleteLoading }],
}));

jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => mockLoginMethods,
}));

jest.mock('@app/hooks/use-save-session-profile', () => ({
  useSaveSessionProfile: () => ({ updateCurrentProfile: mockUpdateCurrentProfile }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

loadLocale('en');
const LL = i18nObject('en');

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const renderPhone = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <PhoneSetting />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const alertCalls: {
  title?: string | null;
  body?: string | null;
  buttons?: AlertButton[];
}[] = [];

const pressAlertButton = async (label: string) => {
  const button = alertCalls[0]?.buttons?.find((candidate) => candidate.text === label);
  await act(async () => {
    await button?.onPress?.();
  });
};

describe('PhoneSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    alertCalls.length = 0;
    mockLoginMethods = {
      loading: false,
      phone: '+50365055539',
      emailVerified: true,
      phoneVerified: true,
    };
    mockPhoneDeleteLoading = false;
    mockPhoneDelete.mockResolvedValue({ data: { userPhoneDelete: { errors: [] } } });
    mockUpdateCurrentProfile.mockResolvedValue(undefined);
    jest
      .spyOn(Alert, 'alert')
      .mockImplementation((title, body, buttons) => alertCalls.push({ title, body, buttons }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks to add a phone number and navigates to registration when none is verified', async () => {
    mockLoginMethods = {
      loading: false,
      phone: undefined,
      emailVerified: true,
      phoneVerified: false,
    };
    await renderPhone();

    expect(screen.getByText(LL.AccountScreen.tapToAddPhoneNumber())).toBeTruthy();

    await fireEvent.press(screen.getByTestId(LL.AccountScreen.tapToAddPhoneNumber()));
    expect(mockNavigate).toHaveBeenCalledWith('phoneRegistrationInitiate');

    // the caret on the right navigates as well, since it falls back to the row action
    await fireEvent.press(screen.getByTestId(`${LL.AccountScreen.tapToAddPhoneNumber()}-right`));
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('shows the verified phone and does nothing on row press', async () => {
    await renderPhone();

    await fireEvent.press(screen.getByTestId('+50365055539'));

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(alertCalls).toHaveLength(0);
  });

  it('shows an empty title when phone is verified but the number is empty', async () => {
    // phoneVerified comes from the hook, so a verified row with no number renders ""
    mockLoginMethods = {
      loading: false,
      phone: null,
      emailVerified: true,
      phoneVerified: true,
    };
    await renderPhone();

    expect(screen.getByTestId('-right')).toBeTruthy();
  });

  it('offers no delete action when the email is not verified', async () => {
    mockLoginMethods = { ...mockLoginMethods, emailVerified: false };
    await renderPhone();

    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    expect(alertCalls).toHaveLength(0);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('prompts before deleting the phone when both phone and email are verified', async () => {
    await renderPhone();

    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    expect(alertCalls).toHaveLength(1);
    expect(alertCalls[0].title).toBe(LL.AccountScreen.deletePhonePromptTitle());
    expect(alertCalls[0].body).toBe(LL.AccountScreen.deletePhonePromptContent());
    expect(alertCalls[0].buttons?.map((button) => button.text)).toEqual([
      LL.common.cancel(),
      LL.common.yes(),
    ]);
  });

  it('does not delete when the prompt is cancelled', async () => {
    await renderPhone();
    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    await pressAlertButton(LL.common.cancel());

    expect(mockPhoneDelete).not.toHaveBeenCalled();
  });

  it('deletes the phone, refreshes the profile and toasts on confirm', async () => {
    await renderPhone();
    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    await pressAlertButton(LL.common.yes());

    expect(mockPhoneDelete).toHaveBeenCalledTimes(1);
    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(toastShow).toHaveBeenCalledTimes(1);
    // LL is the i18n proxy, which no asymmetric matcher accepts; check it by use instead
    const toast = jest.mocked(toastShow).mock.calls[0][0];
    expect(toast.message).toBe(LL.AccountScreen.phoneDeletedSuccessfully());
    expect(toast.type).toBe('success');
    expect(toast.LL.common.yes()).toBe(LL.common.yes());
  });

  it('alerts the error message when deleting fails', async () => {
    mockPhoneDelete.mockRejectedValueOnce(new Error('server down'));
    await renderPhone();
    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    await pressAlertButton(LL.common.yes());

    expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
    expect(toastShow).not.toHaveBeenCalled();
    expect(alertCalls[1]).toEqual({
      title: LL.common.error(),
      body: 'server down',
      buttons: undefined,
    });
  });

  it('alerts an empty message when deleting fails with a non-Error', async () => {
    mockPhoneDelete.mockRejectedValueOnce('nope');
    await renderPhone();
    await fireEvent.press(screen.getByTestId('+50365055539-right'));

    await pressAlertButton(LL.common.yes());

    expect(alertCalls[1]).toEqual({
      title: LL.common.error(),
      body: '',
      buttons: undefined,
    });
  });

  it('shows a skeleton while login methods load', async () => {
    mockLoginMethods = { ...mockLoginMethods, loading: true };
    await renderPhone();

    expect(screen.queryByText('+50365055539')).toBeNull();
  });

  it('shows a spinner while the phone is being deleted', async () => {
    mockPhoneDeleteLoading = true;
    await renderPhone();

    expect(screen.queryByText('+50365055539')).toBeNull();
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
  });
});
