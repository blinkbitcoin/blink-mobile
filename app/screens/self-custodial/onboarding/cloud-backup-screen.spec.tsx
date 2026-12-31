import { IconHero } from '@app/components/icon-hero';
import { InfoBanner } from '@app/components/info-banner';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { MigrationCheckpoint } from '@app/screens/account-migration/hooks';
import { CloudBackupScreen } from '@app/screens/self-custodial/onboarding/cloud-backup-screen';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockHandleBackup = jest.fn();
let mockLoading = false;
let mockIsValid = true;
let mockIsEncrypted = false;
const mockUseCloudBackup = jest.fn();
const mockToggleEncryption = jest.fn();
const mockSetPassword = jest.fn();
const mockSetConfirmPassword = jest.fn();

jest.mock('@app/screens/self-custodial/onboarding/hooks', () => ({
  useCloudBackupForm: () => ({
    isEncrypted: mockIsEncrypted,
    password: 'ValidPass1234!',
    confirmPassword: 'ValidPass1234!',
    toggleEncryption: mockToggleEncryption,
    setPassword: mockSetPassword,
    setConfirmPassword: mockSetConfirmPassword,
    passwordError: undefined,
    confirmPasswordError: undefined,
    isValid: mockIsValid,
  }),
  useCloudBackup: (args: unknown) => {
    mockUseCloudBackup(args);
    return {
      handleBackup: mockHandleBackup,
      loading: mockLoading,
    };
  },
}));

let mockRouteParams: { returnToTransactionId?: string } | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockRouteParams }),
}));

const mockReleaseScreenSecurity = jest.fn(() => Promise.resolve());
const mockAcquireScreenSecurity = jest.fn();
jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: () => mockAcquireScreenSecurity(),
}));

const mockUseMigrationBackupCheckpoint = jest.fn();

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationBackupCheckpoint: (step: string) => mockUseMigrationBackupCheckpoint(step),
}));

jest.mock('@app/components/icon-hero', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    IconHero: jest.fn(({ title, subtitle }: { title: string; subtitle: string }) => (
      <>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
      </>
    )),
  };
});

jest.mock('@app/components/info-banner', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    InfoBanner: jest.fn(({ title, children }: { title?: string; children: React.ReactNode }) => (
      <>
        {title ? <Text>{title}</Text> : null}
        {children}
      </>
    )),
  };
});

loadLocale('en');
const LL = i18nObject('en');

/** Settles the screen guard's lease, whose resolution updates the hook's state. */
const renderScreen = async () => {
  const rendered = await render(
    <ContextForScreen>
      <CloudBackupScreen />
    </ContextForScreen>,
  );
  await flushEffects();
  return rendered;
};

describe('CloudBackupScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAcquireScreenSecurity.mockReturnValue({
      ready: Promise.resolve(),
      release: mockReleaseScreenSecurity,
    });
    mockLoading = false;
    mockIsValid = true;
    mockIsEncrypted = false;
    mockRouteParams = undefined;
  });

  it('hands the note to self transaction it was opened from on to the backup', async () => {
    mockRouteParams = { returnToTransactionId: 'tx-1' };
    await renderScreen();

    expect(mockUseCloudBackup).toHaveBeenLastCalledWith({
      isEncrypted: false,
      password: 'ValidPass1234!',
      returnToTransactionId: 'tx-1',
    });
  });

  it('renders title and subtitle', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.CloudBackup.title())).toBeTruthy();
  });

  it('renders the continue button', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.CloudBackup.continueButton())).toBeTruthy();
  });

  /** Additional encryption is opt-in, so a backup can finish with no passphrase. */
  it('hides the passphrase fields until the user opts in', async () => {
    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.CloudBackup.encryptCheckbox())).toBeTruthy();
    expect(queryByText(LL.BackupScreen.CloudBackup.password())).toBeNull();
    expect(queryByText(LL.BackupScreen.CloudBackup.confirmPassword())).toBeNull();
    expect(queryByText(LL.BackupScreen.CloudBackup.importantTitle())).toBeNull();
  });

  it('calls handleBackup on continue press', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.CloudBackup.continueButton()));
    expect(mockHandleBackup).toHaveBeenCalled();
  });

  /** useCloudBackup reports loading while the phrase is still being read and the pubkey
   *  derived. The hook refuses to run in that window; the screen's job is to show it, so the
   *  user sees a spinner instead of a button that looks idle. */
  it('shows the button in its loading state while the hook reports loading', async () => {
    mockLoading = true;

    const view = await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(view.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
  });

  it('renders the Important InfoBanner with warning icon color', async () => {
    mockIsEncrypted = true;
    await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    const infoBannerMock = InfoBanner as unknown as jest.Mock;
    const props = infoBannerMock.mock.calls[0][0];

    expect(props.icon).toBe('warning');
    expect(props.iconColor).toBe('warning');
    expect(props.title).toBe(LL.BackupScreen.CloudBackup.importantTitle());
  });

  it('renders the hero icon with the green color', async () => {
    await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    const iconHeroMock = IconHero as unknown as jest.Mock;
    const props = iconHeroMock.mock.calls[0][0];

    expect(props.iconColor).toBe(theme.lightColors?.success);
    expect(props.icon).toBe('cloud');
  });

  it('delegates the CloudBackup checkpoint to the migration backup hook', async () => {
    await render(
      <ContextForScreen>
        <CloudBackupScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(mockUseMigrationBackupCheckpoint).toHaveBeenCalledWith(MigrationCheckpoint.CloudBackup);
  });

  /**
   * The encryption password is typed here, and PasswordInput's eye toggle shows it in
   * plain text, so a recents snapshot or a screen recorder would capture it. Guarded from
   * mount, so the first keystroke never lands on an unguarded frame.
   */
  describe('screenshot protection', () => {
    it('guards the encryption password', async () => {
      await render(
        <ContextForScreen>
          <CloudBackupScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      expect(mockAcquireScreenSecurity).toHaveBeenCalledTimes(1);
    });

    it('drops the guard on unmount', async () => {
      const { unmount } = await render(
        <ContextForScreen>
          <CloudBackupScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      await unmount();

      expect(mockReleaseScreenSecurity).toHaveBeenCalledTimes(1);
    });
  });

  describe('optional additional encryption', () => {
    it('backs up without a passphrase unless the user opts in', async () => {
      await renderScreen();

      expect(mockUseCloudBackup).toHaveBeenLastCalledWith({
        isEncrypted: false,
        password: 'ValidPass1234!',
      });
    });

    it('shows the passphrase fields and warning once encryption is on', async () => {
      mockIsEncrypted = true;
      const { getByText } = await renderScreen();

      expect(getByText(LL.BackupScreen.CloudBackup.password())).toBeTruthy();
      expect(getByText(LL.BackupScreen.CloudBackup.confirmPassword())).toBeTruthy();
      expect(getByText(LL.BackupScreen.CloudBackup.importantTitle())).toBeTruthy();
      expect(mockUseCloudBackup).toHaveBeenLastCalledWith({
        isEncrypted: true,
        password: 'ValidPass1234!',
      });
    });

    it('keeps continue disabled until an opted-in passphrase is valid', async () => {
      mockIsEncrypted = true;
      mockIsValid = false;
      const { getByText } = await renderScreen();

      await fireEvent.press(getByText(LL.BackupScreen.CloudBackup.continueButton()));

      expect(mockHandleBackup).not.toHaveBeenCalled();
    });
  });

  describe('while a backup runs', () => {
    it('does not start a second backup', async () => {
      mockLoading = true;
      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('cloud-backup-continue'));

      expect(mockHandleBackup).not.toHaveBeenCalled();
    });

    /** handleBackup holds the passphrase it started with, so an edit landing
     *  mid-upload would leave the screen showing one the backup never used. */
    it('keeps the passphrase fields fixed', async () => {
      mockIsEncrypted = true;
      mockLoading = true;
      const { getByPlaceholderText } = await renderScreen();

      await fireEvent.changeText(
        getByPlaceholderText(LL.BackupScreen.CloudBackup.passwordPlaceholder()),
        'a different passphrase',
      );
      await fireEvent.changeText(
        getByPlaceholderText(LL.BackupScreen.CloudBackup.confirmPasswordPlaceholder()),
        'a different passphrase',
      );

      expect(mockSetPassword).not.toHaveBeenCalled();
      expect(mockSetConfirmPassword).not.toHaveBeenCalled();
    });

    it('lets the passphrase be edited once no backup is running', async () => {
      mockIsEncrypted = true;
      const { getByPlaceholderText } = await renderScreen();

      await fireEvent.changeText(
        getByPlaceholderText(LL.BackupScreen.CloudBackup.passwordPlaceholder()),
        'a new passphrase',
      );
      await fireEvent.changeText(
        getByPlaceholderText(LL.BackupScreen.CloudBackup.confirmPasswordPlaceholder()),
        'a new passphrase',
      );

      expect(mockSetPassword).toHaveBeenCalledWith('a new passphrase');
      expect(mockSetConfirmPassword).toHaveBeenCalledWith('a new passphrase');
    });
  });
});
