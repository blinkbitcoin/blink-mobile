import { AppStateWrapper } from '@app/navigation/app-state';
import { resumeLockDecision } from '@app/navigation/resume-lock-decision';
import type { SecureExists } from '@app/utils/storage/secure-store';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { render } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { flushEffects } from '../../__tests__/helpers/flush-effects';

const mockNavigate = jest.fn();
const mockSetAppLocked = jest.fn();
const mockRefetchQueries = jest.fn();

let mockGracePeriodSeconds = 60;
let mockIsAuthed = true;
let mockIsAnonMode = false;
const mockResetIpCountryLookup = jest.fn();
let mockIsAppLocked = false;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({
    isAppLocked: mockIsAppLocked,
    setAppLocked: mockSetAppLocked,
  }),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ appLockGracePeriodSeconds: mockGracePeriodSeconds }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));

jest.mock('@app/utils/ip-country-lookup', () => ({
  resetIpCountryLookup: () => mockResetIpCountryLookup(),
}));

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => ({ refetchQueries: mockRefetchQueries }),
}));

jest.mock('@app/utils/analytics', () => ({
  logEnterForeground: jest.fn(),
  logEnterBackground: jest.fn(),
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readIsPinEnabled: jest.fn(),
    readIsBiometricsEnabled: jest.fn(),
  },
}));

/** The gate fails closed, so a lock is "off" only on a definite `no`. */
const enablement = (isEnabled: boolean): SecureExists =>
  isEnabled ? { status: 'yes' } : { status: 'no' };

const mockedKeyStore = jest.mocked(KeyStoreWrapper);

/** Drives the real AppState listener the wrapper subscribes with. */
let emitAppState: (state: AppStateStatus) => Promise<void>;

/** The same listener, left mid-flight so that what the wrapper does synchronously can be
 *  told apart from what it does once the keystore has answered. */
let emitAppStateWithoutSettling: (state: AppStateStatus) => void;

const START_TIME_MS = 1_790_000_000_000;
const GRACE_PERIOD_SECONDS = 60;

const renderWrapper = async () => render(<AppStateWrapper />);

const setLock = ({ pin, biometrics }: { pin: boolean; biometrics: boolean }) => {
  mockedKeyStore.readIsPinEnabled.mockResolvedValue(enablement(pin));
  mockedKeyStore.readIsBiometricsEnabled.mockResolvedValue(enablement(biometrics));
};

/** Sends the app away and brings it back after `secondsAway` of wall clock. */
const leaveAndReturn = async (secondsAway: number) => {
  await emitAppState('background');
  jest.setSystemTime(START_TIME_MS + secondsAway * 1000);
  await emitAppState('active');
};

describe('AppStateWrapper', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    jest.setSystemTime(START_TIME_MS);

    mockGracePeriodSeconds = GRACE_PERIOD_SECONDS;
    mockIsAuthed = true;
    mockIsAnonMode = false;
    mockIsAppLocked = false;
    setLock({ pin: true, biometrics: false });

    /** Every foreground the suite drives logs, which would bury the run in noise. */
    jest.spyOn(console, 'info').mockImplementation(() => {});

    /** The jest environment leaves this undefined; the wrapper seeds its ref from it. */
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
    });

    let listener: (state: AppStateStatus) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation((type, handler) => {
      if (type === 'change') listener = handler as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });
    emitAppStateWithoutSettling = (state) => listener(state);
    emitAppState = async (state) => {
      emitAppStateWithoutSettling(state);
      await flushEffects();
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('re-locking on resume', () => {
    it('locks when the app returns after the grace period', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS + 1);

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('authenticationCheck', {
        isResume: true,
      });
    });

    it('stays unlocked when the app returns within the grace period', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS - 1);

      expect(mockSetAppLocked).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('locks on biometrics alone, without a PIN', async () => {
      setLock({ pin: false, biometrics: true });
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS + 1);

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
    });

    it('leaves an unprotected account alone, however long it was away', async () => {
      setLock({ pin: false, biometrics: false });
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS * 100);

      expect(mockSetAppLocked).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    /** The migrated slots can report a failed read in the window before the
     *  first unlock after a reboot. Scoring that as "no lock set" is what would
     *  leave the app open for a user who does have one. */
    it('locks when the store cannot say whether a lock is set', async () => {
      mockedKeyStore.readIsPinEnabled.mockResolvedValue({
        status: 'failed',
        err: new Error('keystore locked'),
      });
      mockedKeyStore.readIsBiometricsEnabled.mockResolvedValue({
        status: 'failed',
        err: new Error('keystore locked'),
      });
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS * 2);

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('authenticationCheck', {
        isResume: true,
      });
    });

    it('honors a grace period served by the remote config', async () => {
      mockGracePeriodSeconds = 300;
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(120);

      expect(mockSetAppLocked).not.toHaveBeenCalled();
    });

    it('locks when the clock was wound back to fake a short trip', async () => {
      /** The trip is measured against the wall clock for want of a monotonic one, so winding
       *  the clock back would otherwise report a negative stay and slip under the grace
       *  period. A clock that moved backwards is not trusted, and locks. */
      await renderWrapper();
      await flushEffects();

      await emitAppState('background');
      jest.setSystemTime(START_TIME_MS - 60 * 60 * 1000);
      await emitAppState('active');

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('authenticationCheck', { isResume: true });
    });

    it('raises the lock only once the keystore has answered, never in the same tick', async () => {
      /** Screens that dismiss themselves on a stale return, the send receipt among them,
       *  run from their own synchronous AppState listener and rely on still being focused
       *  when they do. Locking in this tick would cover them first, so the await before the
       *  navigate is a contract those screens depend on rather than an implementation
       *  detail free to change. */
      await renderWrapper();
      await flushEffects();

      await emitAppState('background');
      jest.setSystemTime(START_TIME_MS + (GRACE_PERIOD_SECONDS + 1) * 1000);

      emitAppStateWithoutSettling('active');

      expect(mockSetAppLocked).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();

      await flushEffects();

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('authenticationCheck', { isResume: true });
    });

    it('locks across the ios sequence, which reaches the background through inactive', async () => {
      await renderWrapper();
      await flushEffects();

      await emitAppState('inactive');
      await emitAppState('background');
      jest.setSystemTime(START_TIME_MS + (GRACE_PERIOD_SECONDS + 1) * 1000);
      await emitAppState('active');

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
    });
  });

  /** A screen that tells how something ended waits while the lock is being decided, since
   *  the lock may yet cover it. */
  describe("telling screens the lock's decision", () => {
    const returnPastGracePeriod = async () => {
      await emitAppState('background');
      jest.setSystemTime(START_TIME_MS + (GRACE_PERIOD_SECONDS + 1) * 1000);
      emitAppStateWithoutSettling('active');
    };

    it('decides from the return until the lock is raised in front', async () => {
      const decidingAtLock: boolean[] = [];
      mockNavigate.mockImplementation(() => decidingAtLock.push(resumeLockDecision.isDeciding()));
      await renderWrapper();
      await flushEffects();

      await returnPastGracePeriod();
      expect(resumeLockDecision.isDeciding()).toBe(true);
      await flushEffects();

      expect(decidingAtLock).toEqual([true]);
      expect(resumeLockDecision.isDeciding()).toBe(false);
    });

    it('decides while the keystore read is out, and is decided once it says no lock is set', async () => {
      let answerPin: (answer: SecureExists) => void = () => undefined;
      mockedKeyStore.readIsPinEnabled.mockReturnValue(
        new Promise((resolve) => {
          answerPin = resolve;
        }),
      );
      mockedKeyStore.readIsBiometricsEnabled.mockResolvedValue(enablement(false));
      await renderWrapper();
      await flushEffects();

      await returnPastGracePeriod();
      await flushEffects();
      expect(resumeLockDecision.isDeciding()).toBe(true);

      answerPin(enablement(false));
      await flushEffects();

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(resumeLockDecision.isDeciding()).toBe(false);
    });

    it('is decided at once for a return within the grace period', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS - 1);

      expect(resumeLockDecision.isDeciding()).toBe(false);
    });

    it('decides nothing for a return the app never left for, such as a dismissed call', async () => {
      const listener = jest.fn();
      const stop = resumeLockDecision.subscribe(listener);
      await renderWrapper();
      await flushEffects();

      await emitAppState('inactive');
      emitAppStateWithoutSettling('active');

      expect(resumeLockDecision.isDeciding()).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      stop();
    });
  });

  describe('transitions that must not lock', () => {
    it('ignores a return the app never left for, such as a dismissed call', async () => {
      await renderWrapper();
      await flushEffects();

      await emitAppState('inactive');
      await emitAppState('active');

      expect(mockSetAppLocked).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('ignores a foreground the app was launched into, having measured no trip away', async () => {
      /** A process woken straight into the background, by a push notification say, reaches
       *  the foreground without this instance ever having seen it leave. */
      Object.defineProperty(AppState, 'currentState', {
        configurable: true,
        value: 'background',
      });
      await renderWrapper();
      await flushEffects();

      await emitAppState('active');

      expect(mockSetAppLocked).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('leaves a cold start still at its unlock screen alone', async () => {
      /** The lock is already up and the user has yet to answer it. Raising it again would
       *  stack a second unlock screen over the first, costing the user two PIN entries. */
      mockIsAppLocked = true;
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS + 1);

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not lock twice for a single trip to the background', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(GRACE_PERIOD_SECONDS + 1);
      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);

      /** A second foreground with no trip away in between: the timestamp is spent. */
      await emitAppState('active');

      expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
    });
  });

  describe('existing foreground behavior', () => {
    /** The document a refetch call named, so the two batches can be told apart. */
    const refetchedOperations = () =>
      mockRefetchQueries.mock.calls.flatMap((call) =>
        (call[0]?.include ?? []).map(
          (document: { definitions: { name?: { value: string } }[] }) =>
            document.definitions[0]?.name?.value,
        ),
      );

    it('refetches the home query when the app returns', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      expect(refetchedOperations()).toContain('homeAuthed');
    });

    /** Sanctions ride the live connection and are evaluated at every session start, so
     *  the verdict is re-asked for on return regardless of who is signed in. */
    it('re-asks for the region verdict when the app returns', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      expect(refetchedOperations()).toContain('regionCheck');
    });

    /** The self-custodial half resolves its own country through a lookup shared for the
     *  whole JS process; keeping it across a session start is the latch this removes. */
    it('drops the shared country lookup when the app returns', async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      expect(mockResetIpCountryLookup).toHaveBeenCalled();
    });

    /** Anon exists so that nothing about the user is read, the connection included. The
     *  guard is asserted here rather than left to the query's own skip. */
    it('asks for no region verdict in Anon mode', async () => {
      mockIsAnonMode = true;
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      expect(refetchedOperations()).not.toContain('regionCheck');
    });

    /** The restrictions verdict retries in one bounded burst; the return to the
     *  foreground is one of the two paths that ask again once the burst is spent. */
    it("re-asks for the account's restrictions when a signed-in user returns", async () => {
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      expect(refetchedOperations()).toContain('custodialRestrictions');
    });

    it('refetches nothing account-bound for a signed-out user', async () => {
      mockIsAuthed = false;
      await renderWrapper();
      await flushEffects();

      await leaveAndReturn(1);

      const operations = refetchedOperations();
      expect(operations).toContain('regionCheck');
      expect(operations).not.toContain('homeAuthed');
      expect(operations).not.toContain('custodialRestrictions');
    });
  });
});
