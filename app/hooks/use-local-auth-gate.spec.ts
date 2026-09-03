import { useAuthGateFailureHandler, useLocalAuthGate } from '@app/hooks/use-local-auth-gate';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import BiometricWrapper from '@app/utils/biometricAuthentication';
import { PinScreenPurpose } from '@app/utils/enum';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { toastShow } from '@app/utils/toast';
import { act, renderHook } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();

/** The stack the gated screen belongs to, and the screen's own route key: the
 *  failure handler names the route it removes rather than saying "back". */
const STACK_KEY = 'stack-key';
const CALLER_ROUTE_KEY = 'caller-route-key';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    push: mockPush,
    goBack: mockGoBack,
    dispatch: mockDispatch,
    getState: () => ({ key: 'stack-key' }),
  }),
  useRoute: () => ({ key: 'caller-route-key' }),
}));

/** What a keyed removal of the caller looks like on the wire. */
const poppedRouteKey = () => {
  const [action] = mockDispatch.mock.calls[0] ?? [];
  return action?.source;
};

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

/** The failure handler only hands LL through to the (mocked) toast. */
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: {} }),
}));

jest.mock('@app/utils/biometricAuthentication', () => ({
  __esModule: true,
  default: {
    isSensorAvailable: jest.fn(),
    authenticate: jest.fn(),
  },
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readIsPinEnabled: jest.fn(),
    readIsBiometricsEnabled: jest.fn(),
  },
}));

const mockIsSensorAvailable = BiometricWrapper.isSensorAvailable as jest.Mock;
const mockAuthenticate = BiometricWrapper.authenticate as jest.Mock;
const mockReadIsPinEnabled = KeyStoreWrapper.readIsPinEnabled as jest.Mock;
const mockReadIsBiometricsEnabled = KeyStoreWrapper.readIsBiometricsEnabled as jest.Mock;

/** The gate reads the slots status-aware: only a definite `no` is unconfigured. */
const settingRead = (isEnabled: boolean) => ({ status: isEnabled ? 'yes' : 'no' });

const arrangeFactors = ({ pin, biometrics }: { pin: boolean; biometrics: boolean }) => {
  mockReadIsPinEnabled.mockResolvedValue(settingRead(pin));
  mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(biometrics));
};

const biometricPromptResolves = (outcome: 'success' | 'failure') =>
  mockAuthenticate.mockImplementation(
    async (_description: string, onSuccess: () => void, onFailure: () => void) => {
      (outcome === 'success' ? onSuccess : onFailure)();
    },
  );

/** The pin challenge resolves through callbacks handed to the pin route; grab them. */
const capturedChallengeParams = () => {
  const call = mockPush.mock.calls.find(([routeName]) => routeName === 'pin');
  return call?.[1];
};

const renderGate = async (overrides: { required?: boolean } = {}) => {
  const onFailure = jest.fn();
  const rendered = await renderHook(() =>
    useLocalAuthGate({ description: 'test', onFailure, ...overrides }),
  );
  return { onFailure, ...rendered };
};

const settle = () => act(async () => {});

describe('useLocalAuthGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsSensorAvailable.mockResolvedValue(true);
  });

  describe('no factor configured', () => {
    it('fails closed by default', async () => {
      arrangeFactors({ pin: false, biometrics: false });

      const { result, onFailure } = await renderGate();
      await settle();

      expect(result.current).toBe(false);
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith('noFactor');
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('opens only on an explicit opt-out', async () => {
      arrangeFactors({ pin: false, biometrics: false });

      const { result, onFailure } = await renderGate({ required: false });
      await settle();

      expect(result.current).toBe(true);
      expect(onFailure).not.toHaveBeenCalled();
    });
  });

  describe('biometrics enabled', () => {
    it('authenticates through the prompt', async () => {
      arrangeFactors({ pin: false, biometrics: true });
      biometricPromptResolves('success');

      const { result } = await renderGate();
      await settle();

      expect(result.current).toBe(true);
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('falls back to the pin challenge when the prompt fails and a pin exists', async () => {
      arrangeFactors({ pin: true, biometrics: true });
      biometricPromptResolves('failure');

      const { result, onFailure } = await renderGate();
      await settle();

      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: PinScreenPurpose.ChallengePin }),
      );
      expect(onFailure).not.toHaveBeenCalled();

      await act(() => capturedChallengeParams().onChallengeSuccess());
      expect(result.current).toBe(true);
    });

    it('fails when the pin challenge is declined', async () => {
      arrangeFactors({ pin: true, biometrics: true });
      biometricPromptResolves('failure');

      const { result, onFailure } = await renderGate();
      await settle();

      await act(() => capturedChallengeParams().onChallengeFailure());

      expect(result.current).toBe(false);
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith('declined');
    });

    it('fails when the prompt fails and no pin exists', async () => {
      arrangeFactors({ pin: false, biometrics: true });
      biometricPromptResolves('failure');

      const { result, onFailure } = await renderGate();
      await settle();

      expect(result.current).toBe(false);
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith('unavailable');
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('skips straight to the pin challenge when the sensor is unavailable', async () => {
      arrangeFactors({ pin: true, biometrics: true });
      mockIsSensorAvailable.mockResolvedValue(false);

      await renderGate();
      await settle();

      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: PinScreenPurpose.ChallengePin }),
      );
    });

    it('never opens on a missing sensor, even for an optional gate', async () => {
      /** The old gate's second fail-open: biometrics enabled but the sensor gone
       *  meant straight through. A configured factor is always enforced. */
      arrangeFactors({ pin: false, biometrics: true });
      mockIsSensorAvailable.mockResolvedValue(false);

      const { result, onFailure } = await renderGate({ required: false });
      await settle();

      expect(result.current).toBe(false);
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith('unavailable');
    });

    it('treats a sensor probe error as a missing sensor', async () => {
      arrangeFactors({ pin: true, biometrics: true });
      mockIsSensorAvailable.mockRejectedValue(new Error('sensor exploded'));

      const { onFailure } = await renderGate();
      await settle();

      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: PinScreenPurpose.ChallengePin }),
      );
      expect(onFailure).not.toHaveBeenCalled();
    });
  });

  describe('pin only', () => {
    it('challenges the pin without ever touching the sensor', async () => {
      /** The old gate's first fail-open: biometrics off meant straight through,
       *  no matter that the user had deliberately set a pin. */
      arrangeFactors({ pin: true, biometrics: false });

      const { result } = await renderGate();
      await settle();

      expect(mockIsSensorAvailable).not.toHaveBeenCalled();
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: PinScreenPurpose.ChallengePin }),
      );

      await act(() => capturedChallengeParams().onChallengeSuccess());
      expect(result.current).toBe(true);
    });
  });

  it('ignores challenge callbacks that land after unmount', async () => {
    arrangeFactors({ pin: true, biometrics: false });

    const { unmount, onFailure } = await renderGate();
    await settle();
    const params = capturedChallengeParams();

    await unmount();
    params.onChallengeSuccess();
    params.onChallengeFailure();

    expect(onFailure).not.toHaveBeenCalled();
  });

  describe('unmounted while the gate is still initiating', () => {
    /** The mounted flag must gate initiation, not just result callbacks: a caller
     *  popped mid-flight must not be challenged (or prompted) over its successor. */
    it('does not challenge when the factor reads settle after unmount', async () => {
      let resolvePin!: (read: { status: string }) => void;
      mockReadIsPinEnabled.mockReturnValue(
        new Promise<{ status: string }>((resolve) => {
          resolvePin = resolve;
        }),
      );
      mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(false));

      const { unmount, onFailure } = await renderGate();
      await unmount();
      await act(async () => resolvePin(settingRead(true)));

      expect(mockPush).not.toHaveBeenCalled();
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(onFailure).not.toHaveBeenCalled();
    });

    it("does not report a required gate's no-factor failure after unmount", async () => {
      let resolvePin!: (read: { status: string }) => void;
      mockReadIsPinEnabled.mockReturnValue(
        new Promise<{ status: string }>((resolve) => {
          resolvePin = resolve;
        }),
      );
      mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(false));

      const { unmount, onFailure } = await renderGate();
      await unmount();
      await act(async () => resolvePin(settingRead(false)));

      expect(onFailure).not.toHaveBeenCalled();
    });

    it('stays quiet when the keystore read rejects after unmount', async () => {
      let rejectPin!: (error: Error) => void;
      mockReadIsPinEnabled.mockReturnValue(
        new Promise<{ status: string }>((_resolve, reject) => {
          rejectPin = reject;
        }),
      );
      mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(false));

      const { unmount, onFailure } = await renderGate();
      await unmount();
      await act(async () => rejectPin(new Error('keystore gone')));

      expect(onFailure).not.toHaveBeenCalled();
    });

    it('does not prompt when the sensor probe settles after unmount', async () => {
      arrangeFactors({ pin: true, biometrics: true });
      let resolveSensor!: (value: boolean) => void;
      mockIsSensorAvailable.mockReturnValue(
        new Promise<boolean>((resolve) => {
          resolveSensor = resolve;
        }),
      );

      const { unmount, onFailure } = await renderGate();
      await settle();
      await unmount();
      await act(async () => resolveSensor(true));

      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
      expect(onFailure).not.toHaveBeenCalled();
    });
  });

  it('fails closed when the keystore itself errors', async () => {
    mockReadIsPinEnabled.mockRejectedValue(new Error('keystore gone'));
    mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(false));

    const { result, onFailure } = await renderGate();
    await settle();

    expect(result.current).toBe(false);
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith('unavailable');
  });

  describe('a slot the store cannot answer for', () => {
    /** The slots' protection class leaves a window before the first device unlock
     *  where the read fails. Scoring that as "no factor configured" would wave a
     *  caller through on the very fail-open this gate exists to close — and it
     *  would do it to the one caller that opted out of `required`. */
    it('challenges the pin rather than waving through when the pin slot is unreadable', async () => {
      mockReadIsPinEnabled.mockResolvedValue({
        status: 'failed',
        err: new Error('locked'),
      });
      mockReadIsBiometricsEnabled.mockResolvedValue(settingRead(false));

      const { result, onFailure } = await renderGate({ required: false });
      await settle();

      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(result.current).toBe(false);
      expect(onFailure).not.toHaveBeenCalled();
    });

    it('prompts rather than waving through when the biometrics slot is unreadable', async () => {
      mockReadIsPinEnabled.mockResolvedValue(settingRead(false));
      mockReadIsBiometricsEnabled.mockResolvedValue({
        status: 'failed',
        err: new Error('locked'),
      });
      mockIsSensorAvailable.mockResolvedValue(true);
      biometricPromptResolves('failure');

      const { result, onFailure } = await renderGate({ required: false });
      await settle();

      /** A wave-through would have opened with no prompt at all. */
      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
      expect(result.current).toBe(false);
      expect(onFailure).toHaveBeenCalledWith('unavailable');
    });

    it('never reaches the no-factor wave-through when both slots are unreadable', async () => {
      const unreadable = { status: 'failed', err: new Error('locked') };
      mockReadIsPinEnabled.mockResolvedValue(unreadable);
      mockReadIsBiometricsEnabled.mockResolvedValue(unreadable);
      mockIsSensorAvailable.mockResolvedValue(false);

      const { result } = await renderGate({ required: false });
      await settle();

      /** Sensor gone, so it falls through to the pin the store might still hold.
       *  Closing here costs a retry, not access: the failure clears on unlock. */
      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(result.current).toBe(false);
    });
  });
});

describe('useAuthGateFailureHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('explains and bounces when no factor is configured', async () => {
    const { result } = await renderHook(() => useAuthGateFailureHandler());

    await act(() => result.current('noFactor'));

    expect(toastShow).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);

    /** The toast copy is wired to the shared (non-card) namespace. */
    const { message } = (toastShow as jest.Mock).mock.calls[0][0];
    loadLocale('en');
    expect(message(i18nObject('en'))).toBe(
      'Authentication is required. You can set up a PIN or biometrics in Security settings.',
    );
  });

  it('explains and bounces when a configured factor cannot be satisfied', async () => {
    const { result } = await renderHook(() => useAuthGateFailureHandler());

    await act(() => result.current('unavailable'));

    expect(toastShow).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('bounces silently on a deliberate decline', async () => {
    const { result } = await renderHook(() => useAuthGateFailureHandler());

    await act(() => result.current('declined'));

    expect(toastShow).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  /**
   * A gate result can land after something else has been pushed on top — an OS
   * biometric prompt interrupted by backgrounding calls back once the resume
   * relock is already showing. An unkeyed removal takes whatever is on top,
   * which there is the lock screen itself.
   */
  describe('what it removes', () => {
    it("names the gated route rather than saying 'back'", async () => {
      const { result } = await renderHook(() => useAuthGateFailureHandler());

      await act(() => result.current('unavailable'));

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(poppedRouteKey()).toBe(CALLER_ROUTE_KEY);
    });

    it('targets the stack it belongs to, which is what makes the key count', async () => {
      // StackRouter honours `source` only when `target` is the navigator's own
      // key; without it the pop silently falls back to the top of the stack.
      const { result } = await renderHook(() => useAuthGateFailureHandler());

      await act(() => result.current('declined'));

      const [action] = mockDispatch.mock.calls[0];
      expect(action.target).toBe(STACK_KEY);
    });

    it('removes exactly one route', async () => {
      const { result } = await renderHook(() => useAuthGateFailureHandler());

      await act(() => result.current('declined'));

      const [action] = mockDispatch.mock.calls[0];
      expect(action.type).toBe('POP');
      expect(action.payload).toEqual({ count: 1 });
    });
  });
});
