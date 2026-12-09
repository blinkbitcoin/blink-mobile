import BiometricWrapper, {
  EXPECTED_BIOMETRIC_ERROR_NAMES,
  isExpectedBiometricError,
} from '@app/utils/biometricAuthentication';

const mockIsSensorAvailable = jest.fn();
const mockAuthenticate = jest.fn();
const mockRelease = jest.fn();

jest.mock('react-native-fingerprint-scanner', () => ({
  __esModule: true,
  default: {
    isSensorAvailable: () => mockIsSensorAvailable(),
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
    release: () => mockRelease(),
  },
}));

const mockLog = jest.fn();
const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: Error[]) => mockRecordError(...args),
  })),
);

const namedError = (name: string, message = name): Error =>
  Object.assign(new Error(message), { name });

describe('isExpectedBiometricError', () => {
  EXPECTED_BIOMETRIC_ERROR_NAMES.forEach((name) => {
    it(`treats ${name} as an expected device/user state`, () => {
      expect(isExpectedBiometricError(namedError(name))).toBe(true);
    });
  });

  it('matches when the name only appears in the message', () => {
    expect(isExpectedBiometricError(new Error('FingerprintScannerNotEnrolled'))).toBe(true);
  });

  it('keeps genuine sensor faults as defects', () => {
    expect(isExpectedBiometricError(namedError('HardwareError'))).toBe(false);
    expect(isExpectedBiometricError(namedError('FingerprintScannerUnknownError'))).toBe(false);
  });
});

describe('BiometricWrapper', () => {
  let consoleDebug: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleDebug = jest.spyOn(console, 'debug').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('isSensorAvailable', () => {
    it('returns true when the scanner reports a biometry type', async () => {
      mockIsSensorAvailable.mockResolvedValue('Face ID');

      await expect(BiometricWrapper.isSensorAvailable()).resolves.toBe(true);
    });

    it('returns false when the scanner reports no biometry type', async () => {
      mockIsSensorAvailable.mockResolvedValue(null);

      await expect(BiometricWrapper.isSensorAvailable()).resolves.toBe(false);
    });

    it('returns false without recording when the rejection is not an Error', async () => {
      mockIsSensorAvailable.mockRejectedValue('unavailable');

      await expect(BiometricWrapper.isSensorAvailable()).resolves.toBe(false);

      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockLog).not.toHaveBeenCalled();
    });

    it('does not record expected states like no enrolled biometrics', async () => {
      mockIsSensorAvailable.mockRejectedValue(
        namedError('FingerprintScannerNotEnrolled', 'no enrolled fingers'),
      );

      await expect(BiometricWrapper.isSensorAvailable()).resolves.toBe(false);

      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('[expected]'));
    });

    it('records genuine sensor faults', async () => {
      mockIsSensorAvailable.mockRejectedValue(namedError('HardwareError', 'sensor dead'));

      await expect(BiometricWrapper.isSensorAvailable()).resolves.toBe(false);

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'sensor dead' }),
      );
    });
  });

  describe('authenticate', () => {
    it('releases the scanner, authenticates with fallback and calls handleSuccess', async () => {
      mockAuthenticate.mockResolvedValue(undefined);
      const handleSuccess = jest.fn();
      const handleFailure = jest.fn();

      await BiometricWrapper.authenticate('Unlock wallet', handleSuccess, handleFailure);

      expect(mockAuthenticate).toHaveBeenCalledWith({
        description: 'Unlock wallet',
        fallbackEnabled: true,
      });
      expect(handleSuccess).toHaveBeenCalledTimes(1);
      expect(handleFailure).not.toHaveBeenCalled();
      // once before authenticating and once in finally
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });

    it('ignores a second call while one is in progress, then accepts calls again', async () => {
      let finish: () => void = () => {};
      mockAuthenticate.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
      const firstSuccess = jest.fn();
      const secondSuccess = jest.fn();

      const first = BiometricWrapper.authenticate('auth', firstSuccess, jest.fn());
      await BiometricWrapper.authenticate('auth', secondSuccess, jest.fn());

      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
      expect(secondSuccess).not.toHaveBeenCalled();

      finish();
      await first;
      expect(firstSuccess).toHaveBeenCalledTimes(1);

      mockAuthenticate.mockResolvedValue(undefined);
      const thirdSuccess = jest.fn();
      await BiometricWrapper.authenticate('auth', thirdSuccess, jest.fn());
      expect(thirdSuccess).toHaveBeenCalledTimes(1);
    });

    it('calls handleFailure without recording when the rejection is not an Error', async () => {
      mockAuthenticate.mockRejectedValue('cancelled');
      const handleFailure = jest.fn();

      await BiometricWrapper.authenticate('auth', jest.fn(), handleFailure);

      expect(handleFailure).toHaveBeenCalledTimes(1);
      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockLog).not.toHaveBeenCalled();
      expect(consoleDebug).toHaveBeenCalledWith(
        { err: 'cancelled' },
        'error during biometric authentication',
      );
      expect(mockRelease).toHaveBeenCalledTimes(2);
    });

    it('does not record user cancellations but still calls handleFailure', async () => {
      mockAuthenticate.mockRejectedValue(namedError('UserCancel', 'user cancelled'));
      const handleSuccess = jest.fn();
      const handleFailure = jest.fn();

      await BiometricWrapper.authenticate('auth', handleSuccess, handleFailure);

      expect(handleFailure).toHaveBeenCalled();
      expect(handleSuccess).not.toHaveBeenCalled();
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('records unexpected authentication failures', async () => {
      mockAuthenticate.mockRejectedValue(namedError('FingerprintScannerUnknownError', 'boom'));
      const handleFailure = jest.fn();

      await BiometricWrapper.authenticate('auth', jest.fn(), handleFailure);

      expect(handleFailure).toHaveBeenCalled();
      expect(mockRecordError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
    });
  });
});
