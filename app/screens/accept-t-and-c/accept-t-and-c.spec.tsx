import { BLOCKED_COUNTRIES_FAQ_LINK } from '@app/config';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { AcceptTermsAndConditionsScreen } from '@app/screens/accept-t-and-c/accept-t-and-c';
import { MigrationCheckpoint } from '@app/screens/account-migration/hooks';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen';
import { AccountMode } from '@app/types/account';
import { StorageFailure } from '@app/utils/storage/storage-failure';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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
const mockToastShow = jest.fn();
const mockReportError = jest.fn();

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@app/utils/toast', () => ({
  ...jest.requireActual('@app/utils/toast'),
  toastShow: (args: unknown) => mockToastShow(args),
}));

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

/** Test Renderer exposes host elements only, so the real button renders inside a probe
 *  that records the props it was given: the double-tap test calls its onPress directly. */
const mockPrimaryButtonProps = jest.fn();
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) => {
      mockPrimaryButtonProps(props);
      return createElement(actual.BlinkPrimaryButton, props);
    },
  };
});
const primaryButtonProps = (): { onPress: () => void; disabled?: boolean } =>
  mockPrimaryButtonProps.mock.lastCall?.[0];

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
    mockSaveCheckpoint.mockResolvedValue({ isSaved: true, failure: null });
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

  /** Two taps landing before React commits the busy button: the second must not issue a
   *  second save, whose answer would navigate a second time. */
  describe('while the acceptance is being saved', () => {
    let landSave: () => void = () => undefined;
    beforeEach(() => {
      mockSaveCheckpoint.mockImplementation(
        () =>
          new Promise((resolve) => {
            landSave = () => resolve({ isSaved: true, failure: null });
          }),
      );
    });

    it('saves and advances once however fast the taps come', async () => {
      await render(
        <ContextForScreen>
          <AcceptTermsAndConditionsScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      const { onPress } = primaryButtonProps();
      await act(async () => {
        onPress();
        onPress();
      });
      await act(async () => landSave());
      await flushEffects();

      expect(mockSaveCheckpoint).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it('shows the button busy until the save answers', async () => {
      await render(
        <ContextForScreen>
          <AcceptTermsAndConditionsScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
      await flushEffects();
      expect(primaryButtonProps().disabled).toBe(true);

      await act(async () => landSave());
      await flushEffects();

      expect(primaryButtonProps().disabled).toBe(false);
    });
  });

  it('does not advance past the terms when the checkpoint write fails', async () => {
    mockSaveCheckpoint.mockResolvedValue({
      isSaved: false,
      failure: StorageFailure.Unknown,
    });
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

  /** A Continue that answers a tap with nothing reads as a broken button, so the refusal
   *  has to be said out loud, and as the device's: "try again later" hides that the funds
   *  are safe and the problem is the store. */
  it('says the progress was not saved when the store refused', async () => {
    mockSaveCheckpoint.mockResolvedValue({
      isSaved: false,
      failure: StorageFailure.Unknown,
    });
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: LL.AccountMigration.storageUnavailable.notSavedBody(),
      }),
    );
  });

  /** Turned away before it reached the store, for want of an owner: not the device's
   *  failure, so it is not blamed on the device. */
  it('keeps the generic apology for a write that never reached the store', async () => {
    mockSaveCheckpoint.mockResolvedValue({ isSaved: false, failure: null });
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: LL.errors.generic() }),
    );
  });

  /** saveCheckpoint stays silent about a save it turned away before the store, so the
   *  screen reports it: once, however many taps the dropped owner lookup costs. */
  it('reports a save refused for want of an owner, once', async () => {
    mockSaveCheckpoint.mockResolvedValue({ isSaved: false, failure: null });
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();
    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockSaveCheckpoint).toHaveBeenCalledTimes(2);
    const ownerlessReports = mockReportError.mock.calls.filter(
      ([operation]) => operation === 'Migration terms',
    );
    expect(ownerlessReports).toHaveLength(1);
  });

  /** The store already reported its own refusal; a second report would double the event. */
  it("leaves a refusal the store reported to the store's report", async () => {
    mockSaveCheckpoint.mockResolvedValue({
      isSaved: false,
      failure: StorageFailure.Unknown,
    });
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  /** The one failure the user can go and fix gets its own words. */
  it('names a full device rather than apologizing generically', async () => {
    mockSaveCheckpoint.mockResolvedValue({
      isSaved: false,
      failure: StorageFailure.OutOfSpace,
    });
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: LL.AccountMigration.storageUnavailable.notSavedOutOfSpaceBody(),
      }),
    );
  });

  it('says nothing when the write lands', async () => {
    await render(
      <ContextForScreen>
        <AcceptTermsAndConditionsScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AcceptTermsAndConditionsScreen.accept()));
    await flushEffects();

    expect(mockToastShow).not.toHaveBeenCalled();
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
    await flushEffects();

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
