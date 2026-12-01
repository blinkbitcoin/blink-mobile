import { recordAppError } from '@app/utils/error-reporting';
import FingerprintScanner from 'react-native-fingerprint-scanner';

// react-native-fingerprint-scanner rejection names that are expected device/user
// states (nothing enrolled, user cancelled, device locked, plain mismatch) rather
// than sensor defects.
export const EXPECTED_BIOMETRIC_ERROR_NAMES: readonly string[] = [
  'FingerprintScannerNotEnrolled',
  'FingerprintScannerNotAvailable',
  'FingerprintScannerNotSupported',
  'UserCancel',
  'UserFallback',
  'SystemCancel',
  'PasscodeNotSet',
  'DeviceLocked',
  'DeviceLockedPermanent',
  'AuthenticationNotMatch',
  'AuthenticationFailed',
  'AuthenticationTimeout',
  'AuthenticationProcessFailed',
];

export const isExpectedBiometricError = (err: Error): boolean =>
  EXPECTED_BIOMETRIC_ERROR_NAMES.some((name) => err.name === name || err.message.includes(name));

// Guards against a second prompt while one is already showing.
let isHandlingAuthenticate = false;

const isSensorAvailable = async (): Promise<boolean> => {
  try {
    const biometryType = await FingerprintScanner.isSensorAvailable();
    return biometryType !== null;
  } catch (err: unknown) {
    if (err instanceof Error) {
      recordAppError(err, { expected: isExpectedBiometricError(err) });
    }
    return false;
  }
};

const authenticate = async (
  description: string,
  handleSuccess: () => void,
  handleFailure: () => void,
): Promise<void> => {
  if (isHandlingAuthenticate) return;
  isHandlingAuthenticate = true;

  try {
    FingerprintScanner.release();
    await FingerprintScanner.authenticate({
      description,
      fallbackEnabled: true,
    });

    handleSuccess();
  } catch (err: unknown) {
    if (err instanceof Error) {
      recordAppError(err, { expected: isExpectedBiometricError(err) });
    }
    // biome-ignore lint/suspicious/noConsole: deliberate diagnostic for a failed biometric prompt, pinned by the spec
    console.debug({ err }, 'error during biometric authentication');
    handleFailure();
  } finally {
    FingerprintScanner.release();
    isHandlingAuthenticate = false;
  }
};

const BiometricWrapper = {
  isSensorAvailable,
  authenticate,
} as const;

export default BiometricWrapper;
