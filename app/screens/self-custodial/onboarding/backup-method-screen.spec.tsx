import { IconHero } from '@app/components/icon-hero';
import { FlagOverride, setFeatureFlagOverride } from '@app/config/feature-flag-overrides';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { BackupMethodScreen } from '@app/screens/self-custodial/onboarding/backup-method-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Platform, Pressable, Text } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockHandleKeychainBackup = jest.fn();
const mockHandleCloudBackup = jest.fn();
const mockHandleManualBackup = jest.fn();
let mockKeychainLoading = false;
let mockIsCloudBackupAvailable = true;
let mockIsCredentialBackupAvailable = true;

jest.mock('@app/screens/self-custodial/onboarding/hooks', () => ({
  useBackupMethods: () => ({
    isDriveBackupAvailable: mockIsCloudBackupAvailable,
    isCredentialBackupAvailable: mockIsCredentialBackupAvailable,
    credentialLoading: mockKeychainLoading,
    handleCredentialBackup: mockHandleKeychainBackup,
    handleCloudBackup: mockHandleCloudBackup,
    handleManualBackup: mockHandleManualBackup,
  }),
}));

const mockUseMigrationBackupCheckpoint = jest.fn();

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationBackupCheckpoint: (step: string) => mockUseMigrationBackupCheckpoint(step),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <Pressable
      testID={`primary-${title}`}
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={disabled ? undefined : onPress}
    >
      <Text>{title}</Text>
    </Pressable>
  ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable testID={`secondary-${title}`} onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));

jest.mock('@app/components/icon-hero', () => {
  return {
    IconHero: jest.fn(({ title, subtitle }: { title: string; subtitle: string }) => (
      <>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
      </>
    )),
  };
});

loadLocale('en');
const LL = i18nObject('en');

describe('BackupMethodScreen', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockKeychainLoading = false;
    mockIsCloudBackupAvailable = true;
    mockIsCredentialBackupAvailable = true;
  });

  afterEach(async () => {
    await act(async () =>
      setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.Default }),
    );
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it('renders title and subtitle', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.BackupMethod.title())).toBeTruthy();
    expect(
      getByText(
        LL.BackupScreen.BackupMethod.subtitle({
          provider: LL.BackupScreen.BackupMethod.appleICloud(),
        }),
      ),
    ).toBeTruthy();
  });

  it('renders all three backup method buttons on Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });

    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.BackupMethod.googleDrive())).toBeTruthy();
    expect(getByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeTruthy();
    expect(getByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy();
  });

  it('calls handleCloudBackup on cloud provider press', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.BackupMethod.appleICloud()));
    expect(mockHandleCloudBackup).toHaveBeenCalled();
  });

  it('calls handleManualBackup on manual backup press', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.BackupMethod.manualBackup()));
    expect(mockHandleManualBackup).toHaveBeenCalled();
  });

  it('calls handleCredentialBackup on password manager press', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });

    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await act(async () => {
      await fireEvent.press(getByText(LL.BackupScreen.BackupMethod.passwordManager()));
    });

    expect(mockHandleKeychainBackup).toHaveBeenCalled();
  });

  it('hides the password manager button when credential backup is unavailable (Android multi-account)', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    mockIsCredentialBackupAvailable = false;

    const { queryByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(queryByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeNull();
    expect(queryByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy();
  });

  it('hides the password manager button on iOS while its flag is off', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    mockIsCredentialBackupAvailable = true;

    const { queryByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(queryByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeNull();
    expect(queryByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy();
  });

  it('saves to the password manager on iOS once its flag is on', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.On });

    const { getByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();
    await act(async () => {
      await fireEvent.press(getByText(LL.BackupScreen.BackupMethod.passwordManager()));
    });

    expect(mockHandleKeychainBackup).toHaveBeenCalled();
  });

  it('hides the password manager button on iOS with its flag on when a second wallet would overwrite the first', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.On });
    mockIsCredentialBackupAvailable = false;

    const { queryByText } = await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(queryByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeNull();
  });

  it('delegates the BackupMethod checkpoint to the migration backup hook', async () => {
    await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(mockUseMigrationBackupCheckpoint).toHaveBeenCalledWith('backupMethod');
  });

  it('renders the hero icon with the green color', async () => {
    await render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    const iconHeroMock = IconHero as unknown as jest.Mock;
    const props = iconHeroMock.mock.calls[0][0];

    expect(props.iconColor).toBe(theme.lightColors?.success);
    expect(props.icon).toBe('cloud');
  });
});
