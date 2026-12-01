import { BLOCKED_COUNTRIES_FAQ_LINK } from '@app/config';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { AcceptTermsAndConditionsScreen } from '@app/screens/accept-t-and-c/accept-t-and-c';
import { MigrationCheckpoint } from '@app/screens/account-migration/hooks';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen';
import { AccountMode } from '@app/types/account';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const mockNavigate = jest.fn();
let mockFlow = 'migration';
let mockMode: string | undefined;
let mockHasParams = true;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
  useRoute: () => ({
    params: mockHasParams ? { flow: mockFlow, mode: mockMode } : undefined,
  }),
}));

const mockSaveCheckpoint = jest.fn();

/** Keeps the real device-location module (and its ip-country lookup) out of the suite. */
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({
    countryCode: 'SV',
    loading: false,
    detectionFailed: false,
    source: 'phone',
  }),
  useIpCountryCode: () => undefined,
  isBlockedCountry: () => false,
  LocationSource: { Phone: 'phone', Ip: 'ip' },
}));

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationCheckpoint: () => ({ saveCheckpoint: mockSaveCheckpoint }),
}));

let mockDeviceAccountEnabled = false;
let mockAppCheckToken: string | undefined;
let mockCreateLoading = false;
const mockUseAppCheckToken = jest.fn();
const mockCreateDeviceAccountAndLogin = jest.fn();
const mockInAppBrowserOpen = jest.fn();

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => ({ deviceAccountEnabled: mockDeviceAccountEnabled }),
}));

jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: (options: { skip: boolean }) => {
    mockUseAppCheckToken(options);
    return mockAppCheckToken;
  },
}));

jest.mock('@app/screens/get-started-screen/use-create-device-account', () => ({
  useCreateDeviceAccount: () => ({
    createDeviceAccountAndLogin: mockCreateDeviceAccountAndLogin,
    loading: mockCreateLoading,
  }),
}));

jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: { open: (url: string) => mockInAppBrowserOpen(url) },
}));

const renderScreen = async () => {
  await render(
    <ContextForScreen>
      <AcceptTermsAndConditionsScreen />
    </ContextForScreen>,
  );
  await flushEffects();
};

const pressAccept = async () =>
  fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));

describe('AcceptTermsAndConditionsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveCheckpoint.mockResolvedValue(true);
    mockFlow = 'migration';
    mockMode = undefined;
    mockHasParams = true;
    mockDeviceAccountEnabled = false;
    mockAppCheckToken = undefined;
    mockCreateLoading = false;
    mockCreateDeviceAccountAndLogin.mockResolvedValue(undefined);
    loadLocale('en');
  });

  it('continues the migration flow to the backup method on accept', async () => {
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupMethod'));
  });

  it('does not advance past the terms when the checkpoint write fails', async () => {
    mockSaveCheckpoint.mockResolvedValue(false);
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('checkpoints past the terms only when Accept is pressed', async () => {
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(mockSaveCheckpoint).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));

    expect(mockSaveCheckpoint).toHaveBeenCalledWith(MigrationCheckpoint.BackupMethod);
  });

  it('routes the self-custodial creation flow to wallet creation, forwarding the mode', async () => {
    mockFlow = 'selfCustodial';
    mockMode = AccountMode.Enhanced;
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialWalletCreation', {
        mode: AccountMode.Enhanced,
      }),
    );
  });
  it('shows the terms copy and the two link buttons', async () => {
    await renderScreen();

    expect(screen.getByText(LL.AcceptTermsAndConditionsScreen.text())).toBeTruthy();
    expect(screen.getByText(LL.AcceptTermsAndConditionsScreen.termsAndConditions())).toBeTruthy();
    expect(screen.getByText(LL.AcceptTermsAndConditionsScreen.prohibitedCountry())).toBeTruthy();
  });

  it('opens the terms page in the in-app browser', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.termsAndConditions()));

    expect(mockInAppBrowserOpen).toHaveBeenCalledWith('https://www.blink.sv/en/terms-conditions');
  });

  it('opens the prohibited countries FAQ in the in-app browser', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.prohibitedCountry()));

    expect(mockInAppBrowserOpen).toHaveBeenCalledWith(BLOCKED_COUNTRIES_FAQ_LINK);
  });

  it('skips the app check token while device accounts are disabled', async () => {
    await renderScreen();

    expect(mockUseAppCheckToken).toHaveBeenCalledWith({ skip: true });
  });

  it('asks for the app check token while device accounts are enabled', async () => {
    mockDeviceAccountEnabled = true;
    await renderScreen();

    expect(mockUseAppCheckToken).toHaveBeenCalledWith({ skip: false });
  });

  it('sends the phone flow to phone account creation', async () => {
    mockFlow = 'phone';
    mockAppCheckToken = 'token';
    await renderScreen();

    await pressAccept();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledWith('login', {
      type: PhoneLoginInitiateType.CreateAccount,
    });
    expect(mockCreateDeviceAccountAndLogin).not.toHaveBeenCalled();
  });

  it('treats a route without params as the phone flow', async () => {
    mockHasParams = false;
    await renderScreen();

    await pressAccept();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledWith('login', {
      type: PhoneLoginInitiateType.CreateAccount,
    });
  });

  it('falls back to phone login for the trial flow when there is no app check token', async () => {
    mockFlow = 'trial';
    await renderScreen();

    await pressAccept();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledWith('login', {
      type: PhoneLoginInitiateType.CreateAccount,
    });
    expect(mockCreateDeviceAccountAndLogin).not.toHaveBeenCalled();
  });

  it('creates a device account for the trial flow with the app check token', async () => {
    mockFlow = 'trial';
    mockAppCheckToken = 'token';
    await renderScreen();

    await pressAccept();
    await flushEffects();

    expect(mockCreateDeviceAccountAndLogin).toHaveBeenCalledWith('token');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('falls back to phone login when creating the device account fails', async () => {
    mockFlow = 'trial';
    mockAppCheckToken = 'token';
    mockCreateDeviceAccountAndLogin.mockRejectedValue(new Error('boom'));
    await renderScreen();

    await pressAccept();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('login', {
        type: PhoneLoginInitiateType.CreateAccount,
      }),
    );
  });

  it('alerts on a flow it does not know', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockFlow = 'somethingElse';
    mockAppCheckToken = 'token';
    await renderScreen();

    await pressAccept();
    await flushEffects();

    expect(alertSpy).toHaveBeenCalledWith('unknown flow');
    expect(mockNavigate).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('replaces the Accept title with a spinner while the device account is being created', async () => {
    mockFlow = 'trial';
    mockAppCheckToken = 'token';
    mockCreateLoading = true;
    await renderScreen();

    expect(screen.queryByText(LL.AcceptTermsAndConditionsScreen.accept())).toBeNull();
    expect(mockCreateDeviceAccountAndLogin).not.toHaveBeenCalled();
  });
});
