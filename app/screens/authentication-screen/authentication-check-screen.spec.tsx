import { updateDeviceSessionCount } from '@app/graphql/client-only-query';
import { AuthenticationCheckScreen } from '@app/screens/authentication-screen/authentication-check-screen';
import BiometricWrapper from '@app/utils/biometricAuthentication';
import { AuthenticationScreenPurpose, PinScreenPurpose } from '@app/utils/enum';
import type { SecureExists } from '@app/utils/storage/secure-store';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { render, screen } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen, ContextForScreenWithTheme } from '../../../__tests__/screens/helper';

const mockReplace = jest.fn();
const mockGoBack = jest.fn();
const mockSetAppUnlocked = jest.fn();

let mockRouteParams: { isResume?: boolean } | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ replace: mockReplace, goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({ setAppUnlocked: mockSetAppUnlocked }),
}));

jest.mock('@app/graphql/client-only-query', () => ({
  updateDeviceSessionCount: jest.fn(),
}));

jest.mock('@app/utils/biometricAuthentication', () => ({
  __esModule: true,
  default: { isSensorAvailable: jest.fn() },
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readIsPinEnabled: jest.fn(),
    readIsBiometricsEnabled: jest.fn(),
    /** Read by the account registry the screen renders under. */
    getSessionProfiles: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('@app/assets/logo/app-logo-dark.svg', () => 'AppLogoDark');
jest.mock('@app/assets/logo/blink-logo-light.svg', () => 'AppLogoLight');

/** The logos are mocked to host elements named after them. */
const logos = (name: 'AppLogoDark' | 'AppLogoLight') =>
  screen.container.queryAll((node) => node.type === name);

const mockedKeyStore = jest.mocked(KeyStoreWrapper);
const mockedBiometrics = jest.mocked(BiometricWrapper);

/** The screen fails closed, so a lock is "off" only on a definite `no`. */
const enablement = (isEnabled: boolean): SecureExists =>
  isEnabled ? { status: 'yes' } : { status: 'no' };

const renderScreen = async () =>
  render(
    <ContextForScreen>
      <AuthenticationCheckScreen />
    </ContextForScreen>,
  );

const setLock = ({
  pin,
  biometrics,
  sensor = true,
}: {
  pin: boolean;
  biometrics: boolean;
  sensor?: boolean;
}) => {
  mockedKeyStore.readIsPinEnabled.mockResolvedValue(enablement(pin));
  mockedKeyStore.readIsBiometricsEnabled.mockResolvedValue(enablement(biometrics));
  mockedBiometrics.isSensorAvailable.mockResolvedValue(sensor);
};

describe('AuthenticationCheckScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;
    setLock({ pin: true, biometrics: false });
  });

  /** A storage fault must send the user to a lock they can pass, never past a
   *  lock they cannot see. */
  it('routes to the screen that has a way out when the store cannot say whether a lock is set', async () => {
    mockedKeyStore.readIsPinEnabled.mockResolvedValue({
      status: 'failed',
      err: new Error('keystore locked'),
    });
    mockedKeyStore.readIsBiometricsEnabled.mockResolvedValue({
      status: 'failed',
      err: new Error('keystore locked'),
    });
    mockedBiometrics.isSensorAvailable.mockResolvedValue(false);

    await renderScreen();
    await flushEffects();

    // Never the bare keypad: it would compare against a secret it cannot read
    // either, and it offers no logout.
    expect(mockReplace).toHaveBeenCalledWith(
      'authentication',
      expect.objectContaining({ isPinEnabled: true }),
    );
  });

  describe('carrying the resume flag to the unlock screen', () => {
    it('marks the biometric screen as a resume', async () => {
      setLock({ pin: true, biometrics: true });
      mockRouteParams = { isResume: true };
      await renderScreen();
      await flushEffects();

      expect(mockReplace).toHaveBeenCalledWith('authentication', {
        screenPurpose: AuthenticationScreenPurpose.Authenticate,
        isPinEnabled: true,
        isResume: true,
      });
    });

    it('marks the pin screen as a resume', async () => {
      mockRouteParams = { isResume: true };
      await renderScreen();
      await flushEffects();

      expect(mockReplace).toHaveBeenCalledWith('pin', {
        screenPurpose: PinScreenPurpose.AuthenticatePin,
        isResume: true,
      });
    });

    it('leaves a cold start unmarked', async () => {
      await renderScreen();
      await flushEffects();

      expect(mockReplace).toHaveBeenCalledWith('pin', {
        screenPurpose: PinScreenPurpose.AuthenticatePin,
        isResume: false,
      });
    });
  });

  describe('with no lock configured', () => {
    it('opens the home screen and counts the session on a cold start', async () => {
      setLock({ pin: false, biometrics: false });
      await renderScreen();
      await flushEffects();

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(updateDeviceSessionCount).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('Primary');
    });

    it('steps back on a resume whose lock was turned off, opening no session', async () => {
      setLock({ pin: false, biometrics: false });
      mockRouteParams = { isResume: true };
      await renderScreen();
      await flushEffects();

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(updateDeviceSessionCount).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  it('shows the light logo under the default theme', async () => {
    await renderScreen();
    await flushEffects();

    expect(logos('AppLogoLight')).toHaveLength(1);
    expect(logos('AppLogoDark')).toHaveLength(0);
  });

  it('swaps in the dark logo when the theme is dark', async () => {
    await render(
      <ContextForScreenWithTheme mode="dark">
        <AuthenticationCheckScreen />
      </ContextForScreenWithTheme>,
    );
    await flushEffects();

    expect(logos('AppLogoDark')).toHaveLength(1);
    expect(logos('AppLogoLight')).toHaveLength(0);
  });

  it('keeps the pin screen when the sensor is unavailable, even with biometrics on', async () => {
    setLock({ pin: true, biometrics: true, sensor: false });
    await renderScreen();
    await flushEffects();

    expect(mockReplace).toHaveBeenCalledWith('pin', {
      screenPurpose: PinScreenPurpose.AuthenticatePin,
      isResume: false,
    });
  });
});
