import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { MAX_LOCKOUT_MS } from '@app/screens/authentication-screen/pin-lockout';

import { PinScreen } from '@app/screens/authentication-screen/pin-screen';
import { PinScreenPurpose } from '@app/utils/enum';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, BackHandler } from 'react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockReset = jest.fn();
const mockGoBack = jest.fn();
const mockSetAppUnlocked = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ reset: mockReset, goBack: mockGoBack }),
}));

jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({ setAppUnlocked: mockSetAppUnlocked }),
}));

const mockLogout = jest.fn();

jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getPin: jest.fn(),
    getPinFailureState: jest.fn(),
    setPinFailureState: jest.fn(),
    clearPinFailureState: jest.fn(),
    setPin: jest.fn(),
    /** Read by the account registry the screen renders under. */
    getSessionProfiles: jest.fn(),
  },
}));

const CORRECT_PIN = '1234';
const WRONG_PIN = '9999';

const mockedStore = jest.mocked(KeyStoreWrapper);

/**
 * A real keystore rather than per-call stubs, because the lockout now re-reads
 * storage on every attempt. Keeping the values here lets a test unmount and
 * re-render the screen to model a force-quit and relaunch.
 */
let stored: { pin: string | null; attempts: number; lockedUntil: number };

const primeStore = () => {
  stored = { pin: CORRECT_PIN, attempts: 0, lockedUntil: 0 };

  mockedStore.getPin.mockImplementation(async () => stored.pin);
  mockedStore.getPinFailureState.mockImplementation(async () => ({
    status: 'found',
    state: { attempts: stored.attempts, lockedUntil: stored.lockedUntil },
  }));
  mockedStore.setPinFailureState.mockImplementation(async ({ attempts, lockedUntil }) => {
    stored.attempts = attempts;
    stored.lockedUntil = lockedUntil;
    return true;
  });
  mockedStore.clearPinFailureState.mockImplementation(async () => {
    stored.attempts = 0;
    stored.lockedUntil = 0;
    return true;
  });
  mockedStore.setPin.mockResolvedValue(true);
  mockedStore.getSessionProfiles.mockResolvedValue([]);
};

const buildRoute = (
  isResume?: boolean,
  screenPurpose: PinScreenPurpose = PinScreenPurpose.AuthenticatePin,
): RouteProp<RootStackParamList, 'pin'> =>
  ({
    key: 'pin',
    name: 'pin',
    params: { screenPurpose, isResume },
  }) as RouteProp<RootStackParamList, 'pin'>;

const renderScreen = async (isResume?: boolean, screenPurpose?: PinScreenPurpose) =>
  render(
    <ContextForScreen>
      <PinScreen route={buildRoute(isResume, screenPurpose)} />
    </ContextForScreen>,
  );

let backHandlerSpy: jest.SpyInstance;

/** Runs whatever the screen registered for the hardware back press, and reports whether it
 *  swallowed it. Nothing registered means the press falls through to the navigator. */
const pressBack = () => {
  const registration = backHandlerSpy.mock.calls.find(
    ([eventName]) => eventName === 'hardwareBackPress',
  );
  return registration?.[1]() ?? false;
};

const enterPin = async (pin: string) => {
  for (const digit of pin.split('')) {
    await fireEvent.press(screen.getByText(digit));
  }
  await flushEffects();
};

describe('PinScreen', () => {
  beforeAll(() => {
    // ContextForScreen's TypesafeI18n serves from loadedLocales; without this
    // every LL string renders as "" and text assertions are vacuous.
    loadLocale('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    primeStore();
    backHandlerSpy = jest.spyOn(BackHandler, 'addEventListener');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('refusing dismissal while the lock is up', () => {
    it('swallows the back press when the lock was pushed by a resume', async () => {
      /** The resume lock sits on top of the screen the user was on, so a back press would
       *  otherwise pop it and reveal the app without a challenge. */
      await renderScreen(true);
      await flushEffects();

      expect(pressBack()).toBe(true);
    });

    it('leaves the back press alone on a cold start, which has nothing behind it', async () => {
      await renderScreen(false);
      await flushEffects();

      expect(pressBack()).toBe(false);
    });

    it('leaves the back press alone while a pin is being created from settings', async () => {
      /** Same screen, no lock: swallowing the press here would strand the user, since the
       *  screen carries no header to go back with. */
      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      expect(pressBack()).toBe(false);
    });
  });

  it('steps back into the screen the user left when the lock came from a resume', async () => {
    await renderScreen(true);
    await flushEffects();

    await enterPin(CORRECT_PIN);

    expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('opens the home screen on a cold start', async () => {
    await renderScreen(false);
    await flushEffects();

    await enterPin(CORRECT_PIN);

    expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Primary' }],
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('treats a missing resume flag as a cold start', async () => {
    await renderScreen(undefined);
    await flushEffects();

    await enterPin(CORRECT_PIN);

    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Primary' }],
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('keeps a wrong pin on the lock, resuming nothing', async () => {
    await renderScreen(true);
    await flushEffects();

    await enterPin(WRONG_PIN);

    expect(mockSetAppUnlocked).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
  });

  describe('brute-force lockout', () => {
    beforeEach(() => {
      // flushEffects relies on setImmediate; keep it real so effects settle.
      jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const advance = async (ms: number) => {
      await flushEffects();
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
      await flushEffects();
    };

    it('persists the attempt and the lockout before showing the result', async () => {
      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);

      expect(mockedStore.setPinFailureState).toHaveBeenCalledTimes(1);
      expect(stored.attempts).toBe(1);
      expect(stored.lockedUntil).toBeGreaterThan(Date.now());
    });

    it('shows how many attempts are left alongside the countdown', async () => {
      // The countdown used to replace this line, so a single typo read as
      // "too many failed attempts" and hid the real count.
      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);

      expect(screen.getByText('Incorrect PIN. 2 attempts remaining.')).toBeTruthy();
      expect(screen.getByText(/try again in/i)).toBeTruthy();
    });

    it('makes the keypad inert while locked, even for the correct pin', async () => {
      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);
      await enterPin(CORRECT_PIN);

      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
      expect(screen.getByText(/try again in/i)).toBeTruthy();
    });

    it('re-enables the keypad after the lockout elapses and clears both keys on success', async () => {
      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);
      await advance(11_000);

      await enterPin(CORRECT_PIN);

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockedStore.clearPinFailureState).toHaveBeenCalled();
      expect(stored).toMatchObject({ attempts: 0, lockedUntil: 0 });
    });

    it('starts locked when a future lockout is persisted (survives relaunch)', async () => {
      stored.lockedUntil = Date.now() + 10_000;

      await renderScreen(false);
      await flushEffects();

      await enterPin(CORRECT_PIN);

      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
      expect(screen.getByText(/try again in/i)).toBeTruthy();
    });

    it('warns about the last attempt after a relaunch, not just in session', async () => {
      // The warning used to live in component state, so relaunching lost it and
      // the next wrong entry wiped the pin and session without notice.
      stored.attempts = 2;

      await renderScreen(false);
      await flushEffects();

      expect(screen.getByText('Incorrect PIN. 1 attempt remaining.')).toBeTruthy();
    });

    it('clamps an absurd persisted lockout and repairs it in storage', async () => {
      // A wall clock rolled backward after the write must not lock forever, and
      // leaving the bad value stored would re-impose the lock on every launch.
      stored.lockedUntil = Date.now() + 100 * 24 * 60 * 60 * 1000;

      await renderScreen(false);
      await flushEffects();
      expect(mockedStore.setPinFailureState).toHaveBeenCalledWith(
        expect.objectContaining({ lockedUntil: expect.any(Number) }),
      );

      await advance(MAX_LOCKOUT_MS + 1000);
      await enterPin(CORRECT_PIN);

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
    });

    it('still logs out on the third failure', async () => {
      stored.attempts = 2;

      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);

      expect(mockLogout).toHaveBeenCalledTimes(1);
      await advance(1000); // the screen sleeps 1s before resetting navigation
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: 'Primary' }],
      });
    });

    it('logs out rather than let an attempt go unrecorded', async () => {
      // A lockout held only in memory dies with the process, so a failed write
      // has to end the session instead of leaving the next guess free.
      mockedStore.setPinFailureState.mockResolvedValue(false);

      await renderScreen(false);
      await flushEffects();

      await enterPin(WRONG_PIN);

      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/try again in/i)).toBeNull();
      expect(
        screen.getByText("Couldn't record the failed attempt securely. Logging out."),
      ).toBeTruthy();
    });

    it('invites a retry, and spends no budget, when the stored pin cannot be read', async () => {
      // A keystore fault is not a wrong entry. Scoring it as one would log the
      // user out and wipe their pin after three unlucky unlocks.
      stored.pin = null;
      stored.attempts = 1;

      await renderScreen(false);
      await flushEffects();

      await enterPin(CORRECT_PIN);

      expect(screen.getByText("Couldn't check your PIN. Please try again.")).toBeTruthy();
      expect(screen.getByText('Incorrect PIN. 2 attempts remaining.')).toBeTruthy();
      expect(stored.attempts).toBe(1);
      expect(mockLogout).not.toHaveBeenCalled();
      expect(screen.queryByText(/try again in/i)).toBeNull();
      expect(screen.getByText('1')).not.toBeDisabled();
    });

    it('refuses a guess made on a fresh mount while the stored lock still runs', async () => {
      // The relaunch bypass: the screen's own state starts at zero attempts and
      // no lock, so a guess entered before hydration used to skip the lock and
      // write the attempt count back down to 1.
      stored.attempts = 2;
      stored.lockedUntil = Date.now() + 25_000;

      await renderScreen(false);
      await enterPin(WRONG_PIN);

      expect(stored.attempts).toBe(2);
      expect(mockLogout).not.toHaveBeenCalled();
    });

    it('reaches the logout even when the app is killed between every guess', async () => {
      // Each guess lands in a freshly mounted screen that has hydrated nothing,
      // and the attacker has to sit out each lock. The budget still runs out.
      for (const { attempt, lockMs } of [
        { attempt: 1, lockMs: 11_000 },
        { attempt: 2, lockMs: 31_000 },
      ]) {
        const { unmount } = await renderScreen(false);
        await flushEffects();
        await enterPin(WRONG_PIN);
        expect(stored.attempts).toBe(attempt);
        await unmount();
        await advance(lockMs);
      }

      await renderScreen(false);
      await flushEffects();
      await enterPin(WRONG_PIN);

      expect(mockLogout).toHaveBeenCalledTimes(1);
    });

    it('never locks the set-pin flow', async () => {
      stored.lockedUntil = Date.now() + 10_000;

      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('1111');
      await enterPin('1111');

      expect(mockedStore.setPin).toHaveBeenCalledWith('1111');
      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  describe('editing the entry', () => {
    it('removes the last digit on backspace so the corrected pin unlocks', async () => {
      await renderScreen(false);
      await flushEffects();

      await enterPin('125');
      await fireEvent.press(screen.getByTestId('pinPadBackspace'));
      await enterPin('34');

      expect(mockedStore.getPin).toHaveBeenCalledTimes(1);
      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockReset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Primary' }] });
    });

    it('clears the unreadable-pin notice as soon as the next digit is pressed', async () => {
      stored.pin = null;

      await renderScreen(false);
      await flushEffects();

      await enterPin(CORRECT_PIN);
      expect(screen.getByText("Couldn't check your PIN. Please try again.")).toBeTruthy();

      await enterPin('1');

      expect(screen.queryByText("Couldn't check your PIN. Please try again.")).toBeNull();
    });

    it('ignores a completed entry when the purpose is neither authenticate nor set', async () => {
      await renderScreen(undefined, 'Unknown' as PinScreenPurpose);
      await flushEffects();

      await enterPin(CORRECT_PIN);

      expect(mockedStore.getPin).not.toHaveBeenCalled();
      expect(mockedStore.setPin).not.toHaveBeenCalled();
      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
      expect(screen.getByText('')).toBeTruthy();
    });
  });

  describe('setting a pin', () => {
    it('asks for the pin, then asks to verify it', async () => {
      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      expect(screen.getByText('Set your PIN code')).toBeTruthy();

      await enterPin('1111');

      expect(screen.getByText('Verify your PIN code')).toBeTruthy();
      expect(mockedStore.setPin).not.toHaveBeenCalled();
    });

    it('stores the pin, clears the failure state and goes back when both entries match', async () => {
      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('2580');
      await enterPin('2580');

      expect(mockedStore.setPin).toHaveBeenCalledWith('2580');
      expect(mockedStore.clearPinFailureState).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('ignores further digits once a full entry is held', async () => {
      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('2580');
      await enterPin('2580');
      await enterPin('2580');

      expect(mockedStore.setPin).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('starts over when the second entry does not match the first', async () => {
      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('1111');
      await enterPin('2222');

      expect(screen.getByText("Pins didn't match - Set your PIN code")).toBeTruthy();
      expect(mockedStore.setPin).not.toHaveBeenCalled();

      // The first entry was forgotten: the next one is a fresh first entry.
      await enterPin('3333');
      expect(screen.getByText('Verify your PIN code')).toBeTruthy();
    });

    it('refuses digits and backspace while the new pin is being stored', async () => {
      // The keypad is not disabled here (no lockout in this flow), so only the
      // in-flight guard stands between a press and a second store.
      let finishStore: (ok: boolean) => void = () => {};
      mockedStore.setPin.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            finishStore = resolve;
          }),
      );

      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('1111');
      await enterPin('1111');

      expect(screen.getByText('1')).not.toBeDisabled();
      await fireEvent.press(screen.getByTestId('pinPadBackspace'));
      await enterPin('5');

      await act(async () => {
        finishStore(true);
      });
      await flushEffects();

      expect(mockedStore.setPin).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Pins didn't match - Set your PIN code")).toBeNull();
    });

    it('alerts and starts over when the pin cannot be stored', async () => {
      // Looks off: both entries matched, yet the helper text says the pins did not match
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      mockedStore.setPin.mockResolvedValue(false);

      await renderScreen(undefined, PinScreenPurpose.SetPin);
      await flushEffects();

      await enterPin('1111');
      await enterPin('1111');

      expect(mockedStore.setPin).toHaveBeenCalledWith('1111');
      expect(alertSpy).toHaveBeenCalledWith('Unable to store your pin.');
      expect(screen.getByText("Pins didn't match - Set your PIN code")).toBeTruthy();
      expect(mockedStore.clearPinFailureState).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('input while a verification is in flight', () => {
    beforeEach(() => {
      // flushEffects relies on setImmediate; keep it real so effects settle.
      jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const advance = async (ms: number) => {
      await flushEffects();
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
      await flushEffects();
    };

    /** Holds the verification open on its stored-pin read. */
    const holdVerification = () => {
      let release: (pin: string) => void = () => {};
      mockedStore.getPin.mockImplementation(
        () =>
          new Promise<string>((resolve) => {
            release = resolve;
          }),
      );
      return async () => {
        await act(async () => {
          release(stored.pin ?? '');
        });
      };
    };

    it('disables the whole keypad, backspace included', async () => {
      // Backspace used to be gated only by the `disabled` prop, and that prop
      // did not cover the verifying window at all — so the pad looked live
      // while quietly swallowing presses.
      await renderScreen(false);
      await flushEffects();

      const release = holdVerification();
      await enterPin(WRONG_PIN);

      expect(screen.getByTestId('pinPadBackspace')).toBeDisabled();
      // The key itself, not its label: toBeDisabled checks the element, as React Native does.
      expect(screen.getByRole('button', { name: '1' })).toBeDisabled();

      await release();
    });

    it('runs exactly one verification however many keys are pressed', async () => {
      await renderScreen(false);
      await flushEffects();

      const release = holdVerification();
      await enterPin(WRONG_PIN);

      await fireEvent.press(screen.getByTestId('pinPadBackspace'));
      await enterPin(WRONG_PIN);

      expect(mockedStore.getPin).toHaveBeenCalledTimes(1);
      await release();
    });

    it('re-enables the keypad once the verification lands', async () => {
      await renderScreen(false);
      await flushEffects();

      const release = holdVerification();
      await enterPin(WRONG_PIN);
      await release();
      await advance(11_000);

      expect(screen.getByText('1')).not.toBeDisabled();
    });
  });
});
