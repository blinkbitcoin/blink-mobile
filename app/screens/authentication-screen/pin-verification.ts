import { recordAppError } from '@app/utils/error-reporting';
import KeyStoreWrapper, { type PinFailureState } from '@app/utils/storage/secureStorage';

/** Consecutive wrong entries the app allows before it ends the session. */
export const MAX_PIN_ATTEMPTS = 3;

/** The keys the PIN's storage faults are reported under. A key names a defect, not a call
 *  site: the first report under one silences the rest for the life of the process, so two
 *  reports share a key only when they are the same slot refusing the same operation. */
export const PinErrorKey = {
  AttemptsRead: 'pin-attempts-read',
  AttemptsWrite: 'pin-attempts-write',
  AttemptsClear: 'pin-attempts-clear',
  PinRead: 'pin-read',
} as const;

export type PinVerification =
  | { readonly outcome: 'unlocked' }
  | {
      readonly outcome: 'wrong';
      readonly attemptsRemaining: number;
    }
  /** The attempt budget is spent. The caller must log out. */
  | { readonly outcome: 'exhausted' }
  /**
   * The failed attempt could not be written down, so the next one would be
   * free. The caller must log out — see the note on failing closed below.
   */
  | { readonly outcome: 'unrecorded' }
  /**
   * The stored PIN itself could not be read, so nothing was compared and no
   * budget was spent. The caller should invite a retry — see verifyPin.
   */
  | { readonly outcome: 'unreadable' };

export type PinAttemptsRead =
  | { readonly status: 'readable'; readonly state: PinFailureState }
  | { readonly status: 'unreadable' };

/**
 * Reads the persisted attempt count.
 *
 * Floored and truncated, so a stored value that is negative or fractional —
 * a tampered slot, a half-written one — cannot widen the budget or render as
 * a fractional number of attempts remaining.
 */
export const readPinAttempts = async (): Promise<PinAttemptsRead> => {
  const read = await KeyStoreWrapper.getPinFailureState();

  if (read.status === 'failed') {
    recordAppError(new Error('PIN attempt count could not be read'), {
      alwaysRecord: true,
      dedupKey: PinErrorKey.AttemptsRead,
    });
    return { status: 'unreadable' };
  }

  const stored = read.status === 'found' ? read.state : { attempts: 0 };

  return {
    status: 'readable',
    state: { attempts: Math.max(0, Math.trunc(stored.attempts)) },
  };
};

/**
 * The single authority on whether an entered PIN opens the app.
 *
 * Every input to the decision is read from storage at call time, never from
 * React state. That is what makes the budget survive a relaunch: a
 * verification racing the screen's own hydration still sees the true failure
 * count, so it can neither spend a budget twice nor overwrite a higher count
 * with a lower one.
 */
export const verifyPin = async (enteredPin: string): Promise<PinVerification> => {
  const attemptsRead = await readPinAttempts();

  if (attemptsRead.status === 'unreadable') {
    return { outcome: 'unreadable' };
  }

  const { attempts } = attemptsRead.state;
  const storedPin = await KeyStoreWrapper.getPin();

  // A keystore fault and a PIN that is not there arrive identically, and
  // neither is something the user did: scoring it as a wrong entry would spend
  // the budget — and eventually the session and the PIN — of someone who typed
  // nothing wrong. Nothing is written, so a retry costs the attacker nothing
  // either; what stops them is the same budget, still intact.
  if (storedPin === null || storedPin.length === 0) {
    recordAppError(new Error('PIN could not be read'), {
      alwaysRecord: true,
      dedupKey: PinErrorKey.PinRead,
    });
    return { outcome: 'unreadable' };
  }

  if (enteredPin === storedPin) {
    // Awaited so a kill right after unlock can't leave a spent budget behind.
    // Entry is never refused over a storage fault — the PIN was proven correct
    // — but a clear that could not land would log this user out on their next
    // typo, so it is reported.
    if (!(await KeyStoreWrapper.clearPinFailureState())) {
      recordAppError(new Error('PIN attempt count could not be cleared'), {
        alwaysRecord: true,
        dedupKey: PinErrorKey.AttemptsClear,
      });
    }
    return { outcome: 'unlocked' };
  }

  const failures = attempts + 1;

  if (failures >= MAX_PIN_ATTEMPTS) {
    /** Written so the stored count says what happened, and awaited so the
     *  logout that follows does not race it. The budget does not rest on it:
     *  a count left one short of the cap makes the next wrong entry exhaust it
     *  just the same, and the keypad shows one attempt left either way. A
     *  write the keystore refused is still worth knowing about, as a signal
     *  about the keystore. It is the slot the write below reports on, refusing
     *  the same write, so it goes under the same key. */
    if (!(await KeyStoreWrapper.setPinFailureState({ attempts: failures }))) {
      recordAppError(new Error('Spent PIN budget could not be recorded'), {
        alwaysRecord: true,
        dedupKey: PinErrorKey.AttemptsWrite,
      });
    }
    return { outcome: 'exhausted' };
  }

  const persisted = await KeyStoreWrapper.setPinFailureState({ attempts: failures });

  if (!persisted) {
    // Fail closed. A budget held only in memory dies with the process, so a
    // refusal the screen alone enforces would be bypassed by force-quitting.
    // Logging out is the only refusal that survives a relaunch.
    recordAppError(new Error('PIN attempt could not be persisted'), {
      alwaysRecord: true,
      dedupKey: PinErrorKey.AttemptsWrite,
    });
    return { outcome: 'unrecorded' };
  }

  return {
    outcome: 'wrong',
    attemptsRemaining: MAX_PIN_ATTEMPTS - failures,
  };
};
