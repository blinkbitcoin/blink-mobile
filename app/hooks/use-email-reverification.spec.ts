import { useEmailReverification } from '@app/hooks/use-email-reverification';
import { LoginMethodAddition } from '@app/types/two-factor-enforcement';
import { act, renderHook } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import { flushEffects } from '../../__tests__/helpers/flush-effects';

const EMAIL = 'someone@example.com';

const mockNavigate = jest.fn();
/** Whether the screen the hook runs on is the one in front, answered per call. */
const mockIsFocused = jest.fn(() => true);
type FocusListener = () => void;
const mockAddListener = jest.fn((_event: string, _listener: FocusListener) => jest.fn());
/** One object for every render, as the navigator hands a screen one object. */
const mockNavigation = {
  navigate: mockNavigate,
  isFocused: () => mockIsFocused(),
  addListener: mockAddListener,
};
/** Each test gets sessions of its own: the hook keeps module state (the sequence in
 *  flight, the code screen owed per session), and a test that fails midway must not
 *  hand the next one a session it had started on. */
let testCount = 0;
let sessionA = '';
let sessionB = '';
let mockToken = '';
let mockAccountId: string | undefined = 'custodial-default';
const mockEmailDelete = jest.fn();
const mockRegistrationInitiate = jest.fn();
let mockTotpEnabled = false;

jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => ({ hasAuthenticator: mockTotpEnabled }),
}));

jest.mock('@app/graphql/generated', () => ({
  useUserEmailDeleteMutation: () => [mockEmailDelete, { loading: false }],
  useUserEmailRegistrationInitiateMutation: () => [mockRegistrationInitiate, { loading: false }],
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: { blinkAuthToken: mockToken, activeAccountId: mockAccountId },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AccountScreen: {
        emailUnverified: () => 'Email not verified',
        emailUnverifiedContent: () => 'Send the code again?',
      },
      common: {
        cancel: () => 'Cancel',
        ok: () => 'OK',
      },
    },
  }),
}));

/** A button of the prompt raised by the given call, the first one unless told otherwise. */
const alertButton = (label: string, prompt = 0) => {
  const [, , buttons] = jest.mocked(Alert.alert).mock.calls[prompt];
  return (buttons as AlertButton[]).find(({ text }) => text === label);
};

/** Inside `act`, as the sequence the button starts renders the hook's running state. */
const pressAlertButton = async (label: string, prompt = 0) => {
  await act(async () => {
    await alertButton(label, prompt)?.onPress?.();
  });
};

/** Answers the prompt and leaves the sequence it started running. */
const pressOkAndLeaveRunning = async (prompt = 0) => {
  await act(async () => {
    alertButton('OK', prompt)?.onPress?.();
  });
};

/** The focus listeners installed so far: one per screen to join a sequence on focus,
 *  plus one for a covered screen to move on later. */
const focusListeners = () =>
  mockAddListener.mock.calls.filter(([event]) => event === 'focus').map(([, listener]) => listener);

/** What removes the last focus listener installed, whatever else was listened to since. */
const lastFocusUnsubscribe = () => {
  const { calls, results } = mockAddListener.mock;
  const focusResults = results.filter((_result, index) => calls[index][0] === 'focus');
  return focusResults.at(-1)?.value;
};

const registrationResult = (data: Record<string, unknown>): { data: Record<string, unknown> } => ({
  data: { userEmailRegistrationInitiate: data },
});

/** The requests held back by a test, released after it so the sequence in flight,
 *  which outlives the hook, never leaks into the next test. */
let heldAnswers: (() => void)[] = [];

/** A delete that answers only when the test says so. */
const deletionHeld = () => {
  let finish = () => {};
  mockEmailDelete.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  heldAnswers.push(finish);
  return () => finish();
};

/** A registration that answers, with a registration to validate, only when the test
 *  says so. */
const registrationHeld = () => {
  let finish = () => {};
  mockRegistrationInitiate.mockReturnValue(
    new Promise((resolve) => {
      finish = () =>
        resolve(registrationResult({ errors: [], emailRegistrationId: 'registration-id' }));
    }),
  );
  heldAnswers.push(finish);
  return () => finish();
};

// eslint-disable-next-line max-lines-per-function -- one hook's suite, sharing the mock reset and the held answers above; splitting solely to meet the line cap would scatter cases that are read together
describe('useEmailReverification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);
    testCount += 1;
    sessionA = `session-of-account-a:${testCount}`;
    sessionB = `session-of-account-b:${testCount}`;
    mockToken = sessionA;
    mockAccountId = 'custodial-default';
    mockTotpEnabled = false;
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    // The give-up branches log on purpose; the assertions cover them.
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockEmailDelete.mockResolvedValue({ data: {} });
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({ errors: [], emailRegistrationId: 'registration-id' }),
    );
  });

  afterEach(async () => {
    for (const finish of heldAnswers) finish();
    heldAnswers = [];
    await flushEffects();
    jest.useRealTimers();
  });

  it('asks before touching the address already on the account', async () => {
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);

    expect(Alert.alert).toHaveBeenCalledWith(
      'Email not verified',
      'Send the code again?',
      expect.any(Array),
    );
    expect(mockEmailDelete).not.toHaveBeenCalled();
  });

  /** The server asks for the authenticator's code to remove and register the address,
   *  so the code screen runs both. */
  it('hands both requests to the code screen on an account with an authenticator', async () => {
    mockTotpEnabled = true;
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', {
      addition: LoginMethodAddition.EmailReverify,
      email: EMAIL,
    });
    expect(mockEmailDelete).not.toHaveBeenCalled();
    expect(mockRegistrationInitiate).not.toHaveBeenCalled();
  });

  describe('with an authenticator, prompts the code screen must not follow', () => {
    const codeScreenCalls = () =>
      mockNavigate.mock.calls.filter(([route]) => route === 'loginMethodCode');

    it('ignores a prompt answered under a session switched to since', async () => {
      mockTotpEnabled = true;
      const { result, rerender } = await renderHook(() => useEmailReverification());
      result.current.promptReverification(EMAIL);

      mockToken = sessionB;
      await rerender({});
      await pressAlertButton('OK');

      expect(codeScreenCalls()).toHaveLength(0);
    });

    it('ignores a prompt answered once its screen is gone', async () => {
      mockTotpEnabled = true;
      const { result, unmount } = await renderHook(() => useEmailReverification());
      result.current.promptReverification(EMAIL);

      await unmount();
      await pressAlertButton('OK');

      expect(codeScreenCalls()).toHaveLength(0);
    });

    /** A sequence started before the authenticator was read may still register. */
    it('ignores a prompt raised over a sequence still running', async () => {
      deletionHeld();
      const starter = await renderHook(() => useEmailReverification());
      starter.result.current.promptReverification(EMAIL);
      await pressOkAndLeaveRunning();

      mockTotpEnabled = true;
      const other = await renderHook(() => useEmailReverification());
      other.result.current.promptReverification(EMAIL);
      await pressAlertButton('OK', 1);

      expect(codeScreenCalls()).toHaveLength(0);
    });

    /** Its removal would take the address from under the code screen shown since. */
    it('ignores a prompt overtaken by a sequence shown since', async () => {
      const { result, rerender } = await renderHook(() => useEmailReverification());
      result.current.promptReverification(EMAIL);
      mockTotpEnabled = true;
      await rerender({});
      result.current.promptReverification(EMAIL);

      await pressAlertButton('OK', 0);
      await flushEffects();
      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', expect.anything());
      await pressAlertButton('OK', 1);

      expect(codeScreenCalls()).toHaveLength(0);
    });
  });

  /** An authenticator added on another device since the account was read: the address
   *  is removed already, and only the code screen can add it again. */
  it('hands the addition to the code screen when the register needs the code', async () => {
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({
        errors: [{ message: 'Code required', code: 'TOTP_CODE_REQUIRED' }],
        emailRegistrationId: null,
      }),
    );
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', {
      addition: LoginMethodAddition.Email,
      email: EMAIL,
    });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(result.current.spinner).toBe(false);
  });

  /** Shown, the code screen stands for the one the sequence owed: a prompt raised
   *  meanwhile starts nothing, as a removal would take the address from under it. */
  it('starts nothing from a prompt raised before the code screen it opened', async () => {
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({
        errors: [{ message: 'Code required', code: 'TOTP_CODE_REQUIRED' }],
        emailRegistrationId: null,
      }),
    );
    const finishDeletion = deletionHeld();
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    result.current.promptReverification(EMAIL);

    finishDeletion();
    await flushEffects();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    await pressAlertButton('OK', 1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** Covered when the answer lands, the screen leaves the code screen for later and
   *  says the refusal, as it did before. */
  it('says the code is needed instead when its screen is no longer in front', async () => {
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({
        errors: [{ message: 'Code required', code: 'TOTP_CODE_REQUIRED' }],
        emailRegistrationId: null,
      }),
    );
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);

    mockIsFocused.mockReturnValue(false);
    await pressAlertButton('OK');

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenLastCalledWith('Code required');
  });

  /** Registration is refused while any address sits on the identity, so the
   *  stale one has to go first — and it must not be cached away. */
  it('deletes the stale address, registers it again and moves to the code screen', async () => {
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(mockEmailDelete).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
    expect(mockRegistrationInitiate).toHaveBeenCalledWith({
      variables: { input: { email: EMAIL } },
    });
    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
      email: EMAIL,
      emailRegistrationId: 'registration-id',
    });
  });

  /** Callers hold their screen on the spinner, so it must not drop between the two
   *  requests, whatever each mutation reports about itself in between. */
  it('reports the sequence as running from the first request until the last has answered', async () => {
    const finishDeletion = deletionHeld();
    const finishRegistration = registrationHeld();
    const { result } = await renderHook(() => useEmailReverification());
    expect(result.current.spinner).toBe(false);

    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    expect(result.current.spinner).toBe(true);

    finishDeletion();
    await flushEffects();
    expect(result.current.spinner).toBe(true);

    finishRegistration();
    await flushEffects();
    expect(result.current.spinner).toBe(false);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** Two taps before the native alert takes over raise two prompts from the same
   *  render; answering both must not run the delete a second time mid-registration. */
  it('runs one sequence when two prompts are answered before the first is done', async () => {
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    result.current.promptReverification(EMAIL);
    await act(async () => {
      const firstRun = alertButton('OK', 0)?.onPress?.();
      await alertButton('OK', 1)?.onPress?.();
      await firstRun;
    });

    expect(mockEmailDelete).toHaveBeenCalledTimes(1);
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** A screen reopened while the sequence runs joins it on mount, shows it running, and
   *  is the one to move on, since the screen that started the sequence was left. */
  it('joins a sequence in flight on mount, and moves on in place of the screen that was left', async () => {
    const finishDeletion = deletionHeld();
    const left = await renderHook(() => useEmailReverification());
    left.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await left.unmount();

    const reopened = await renderHook(() => useEmailReverification());
    await flushEffects();

    expect(reopened.result.current.spinner).toBe(true);
    expect(mockEmailDelete).toHaveBeenCalledTimes(1);

    finishDeletion();
    await flushEffects();

    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
      email: EMAIL,
      emailRegistrationId: 'registration-id',
    });
    expect(reopened.result.current.spinner).toBe(false);
  });

  /** A screen beneath the starter was mounted before the sequence began, so it meets
   *  the sequence only when it comes to the front again. */
  it('joins a sequence in flight when its screen comes to the front, not only on mount', async () => {
    const finishDeletion = deletionHeld();
    const beneath = await renderHook(() => useEmailReverification());
    const [joinOnFocus] = focusListeners();
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await starter.unmount();
    expect(beneath.result.current.spinner).toBe(false);

    await act(async () => joinOnFocus());

    expect(beneath.result.current.spinner).toBe(true);

    finishDeletion();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(beneath.result.current.spinner).toBe(false);
  });

  it('moves on once per sequence, however many screens waited on it', async () => {
    const finishDeletion = deletionHeld();
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const joiner = await renderHook(() => useEmailReverification());
    await flushEffects();
    expect(joiner.result.current.spinner).toBe(true);

    finishDeletion();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(starter.result.current.spinner).toBe(false);
    expect(joiner.result.current.spinner).toBe(false);
  });

  /** A sequence is the account's: one a previous session started, and whose request
   *  still runs after a switch or a fresh login, is nobody's to join or to be moved
   *  on by, and nothing runs alongside it, since its register may still land here. */
  it('neither joins nor runs alongside a sequence another session started, and moves on by it for nobody', async () => {
    const finishDeletion = deletionHeld();
    const previous = await renderHook(() => useEmailReverification());
    previous.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await previous.unmount();

    mockToken = sessionB;
    const next = await renderHook(() => useEmailReverification());
    await flushEffects();
    expect(next.result.current.spinner).toBe(false);

    next.result.current.promptReverification('other@example.com');
    await pressAlertButton('OK', 1);
    expect(mockEmailDelete).toHaveBeenCalledTimes(1);
    expect(next.result.current.spinner).toBe(false);

    finishDeletion();
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** A self-custodial profile keeps the custodial token stored while it is active, so
   *  the profile is part of the session, not the token alone. */
  it('treats a sequence of a profile switched away from under the same token as absent', async () => {
    const finishDeletion = deletionHeld();
    const custodial = await renderHook(() => useEmailReverification());
    custodial.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await custodial.unmount();

    mockAccountId = 'self-custodial-1';
    const selfCustodial = await renderHook(() => useEmailReverification());
    await flushEffects();
    expect(selfCustodial.result.current.spinner).toBe(false);

    finishDeletion();
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** A request that never answers must not keep any screen waiting for the life of the
   *  process: at the deadline the sequence is over for every screen, and what its
   *  requests still answer goes nowhere, not even to the backend. The requests keep
   *  their place until they settle, since a new delete over one still on its way could
   *  end with no address at all. */
  it('ends a sequence for every screen at its deadline, holds its place until its requests settle, and drops what they still answer', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const finishStalledDeletion = deletionHeld();
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const waiter = await renderHook(() => useEmailReverification());
    await flushEffects();
    expect(waiter.result.current.spinner).toBe(true);

    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    await flushEffects();

    expect(starter.result.current.spinner).toBe(false);
    expect(waiter.result.current.spinner).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();

    /** The stalled delete is still on its way: nothing starts over it. */
    waiter.result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 1);
    expect(mockEmailDelete).toHaveBeenCalledTimes(1);

    /** Its register still follows, so the account is not left without the address;
     *  nobody is moved on by it. */
    finishStalledDeletion();
    await flushEffects();
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();

    /** Settled, the stalled sequence makes way for a fresh one. */
    mockEmailDelete.mockResolvedValue({ data: {} });
    waiter.result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 2);

    expect(mockEmailDelete).toHaveBeenCalledTimes(2);
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(2);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** A registration that answers with an error only the sequence's own screens should
   *  hear about. */
  const registrationRefusedHeld = () => {
    let finish = () => {};
    mockRegistrationInitiate.mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve(
            registrationResult({
              errors: [{ message: 'Email already taken' }],
              emailRegistrationId: null,
            }),
          );
      }),
    );
    heldAnswers.push(finish);
    return () => finish();
  };

  /** The address is gone by then: the refusal is the one word the user gets of it. */
  it('still shows the error of a register refused past the deadline', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const finishRefusedRegistration = registrationRefusedHeld();
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    await flushEffects();
    expect(result.current.spinner).toBe(false);

    finishRefusedRegistration();
    await flushEffects();

    expect(jest.mocked(Alert.alert).mock.calls).toHaveLength(2);
    expect(Alert.alert).toHaveBeenLastCalledWith('Email already taken');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** The client treats a custodial profile id that was never saved and the custodial
   *  default as the same session; saving it under the screen is not a switch. */
  it('keeps the sequence when the custodial profile id is first saved under the screen', async () => {
    mockAccountId = undefined;
    const finishDeletion = deletionHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();

    mockAccountId = 'custodial-default';
    await rerender({});
    finishDeletion();
    await flushEffects();

    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('shows no error of a registration answered under a session switched to meanwhile', async () => {
    const finishRefusedRegistration = registrationRefusedHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await flushEffects();
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);

    mockToken = sessionB;
    await rerender({});
    finishRefusedRegistration();
    await flushEffects();

    expect(jest.mocked(Alert.alert).mock.calls).toHaveLength(1);
  });

  /** Another account's sequence touches its own address only. */
  it('keeps a code screen owed under one session when another session starts a sequence', async () => {
    const finishDeletion = deletionHeld();
    const covered = await renderHook(() => useEmailReverification());
    covered.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();
    const moveOnOnFocus = focusListeners().at(-1);
    mockIsFocused.mockReturnValue(true);

    mockToken = sessionB;
    mockEmailDelete.mockResolvedValue({ data: {} });
    const other = await renderHook(() => useEmailReverification());
    other.result.current.promptReverification('other@example.com');
    await pressAlertButton('OK', 1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    mockToken = sessionA;
    await covered.rerender({});
    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(2);
    expect(mockNavigate).toHaveBeenLastCalledWith(
      'emailRegistrationValidate',
      expect.objectContaining({ email: EMAIL }),
    );
  });

  it('lets a newer sequence of the session take the place of an older one owed, whatever another session ran in between', async () => {
    const finishDeletion = deletionHeld();
    const covered = await renderHook(() => useEmailReverification());
    covered.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();
    const moveOnOnFocus = focusListeners().at(-1);
    mockIsFocused.mockReturnValue(true);

    mockToken = sessionB;
    mockEmailDelete.mockResolvedValue({ data: {} });
    const other = await renderHook(() => useEmailReverification());
    other.result.current.promptReverification('other@example.com');
    await pressAlertButton('OK', 1);
    await other.unmount();

    mockToken = sessionA;
    await covered.rerender({});
    const newer = await renderHook(() => useEmailReverification());
    newer.result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 2);
    expect(mockNavigate).toHaveBeenCalledTimes(2);

    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('waits on the sequence it already joined when it is asked for from that screen too', async () => {
    const finishDeletion = deletionHeld();
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const joiner = await renderHook(() => useEmailReverification());
    await flushEffects();
    expect(joiner.result.current.spinner).toBe(true);

    joiner.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning(1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(1);

    finishDeletion();
    await flushEffects();

    expect(joiner.result.current.spinner).toBe(false);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('keeps only the latest pending focus of a covered screen, and lets it go on unmount', async () => {
    const finishFirst = deletionHeld();
    const { result, unmount } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishFirst();
    await flushEffects();
    const removeFirst = lastFocusUnsubscribe();

    const finishSecond = deletionHeld();
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning(1);
    finishSecond();
    await flushEffects();
    const removeSecond = lastFocusUnsubscribe();
    expect(removeFirst).toHaveBeenCalledTimes(1);

    await unmount();

    expect(removeSecond).toHaveBeenCalledTimes(1);
  });

  it('starts nothing from a prompt answered after the app removed its screen', async () => {
    const { result, unmount } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);

    await unmount();
    await pressAlertButton('OK');

    expect(mockEmailDelete).not.toHaveBeenCalled();
  });

  /** The running state is the sequence's the screen waits on now: the end of one it
   *  waited on earlier must not clear it. */
  it('keeps the running state of a screen that moved on to a newer sequence when an older one ends', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const finishOldDeletion = deletionHeld();
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    await flushEffects();
    expect(result.current.spinner).toBe(false);
    finishOldDeletion();
    await flushEffects();

    const finishNewDeletion = deletionHeld();
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning(1);
    expect(result.current.spinner).toBe(true);

    await flushEffects();
    expect(result.current.spinner).toBe(true);

    finishNewDeletion();
    await flushEffects();
    expect(result.current.spinner).toBe(false);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** The session is judged when the focus comes: a switch can happen while the screen
   *  is covered, and be undone later. */
  it('keeps a covered screen waiting through a focus under another session, and moves on once back under its own', async () => {
    const finishDeletion = deletionHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();
    const moveOnOnFocus = focusListeners().at(-1);
    const removeMoveOn = lastFocusUnsubscribe();

    mockToken = sessionB;
    await rerender({});
    await act(() => moveOnOnFocus?.());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(removeMoveOn).not.toHaveBeenCalled();

    mockToken = sessionA;
    await rerender({});
    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(removeMoveOn).toHaveBeenCalledTimes(1);
  });

  /** In front, the screen has no later focus to wait for. */
  it('shows nothing on a screen in front when the register answers under a session switched to meanwhile', async () => {
    const finishRegistration = registrationHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await flushEffects();

    mockToken = sessionB;
    await rerender({});
    finishRegistration();
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(result.current.spinner).toBe(false);
  });

  /** The second tap's prompt is answered over the code screen the first one led to. */
  it('starts nothing from a prompt answered after a sequence started since it was raised', async () => {
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 0);
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    await pressAlertButton('OK', 1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(result.current.spinner).toBe(false);
  });

  it('starts nothing from a prompt raised over a sequence in flight that has been shown since', async () => {
    const finishDeletion = deletionHeld();
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const other = await renderHook(() => useEmailReverification());
    other.result.current.promptReverification(EMAIL);
    finishDeletion();
    await flushEffects();
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    await pressAlertButton('OK', 1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting on its own sequence when the screen comes to the front again', async () => {
    const finishDeletion = deletionHeld();
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const joinOnFocus = focusListeners()[0];

    await act(() => joinOnFocus?.());

    expect(result.current.spinner).toBe(true);
    finishDeletion();
    await flushEffects();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** Judged when the screen is in front, not when the answer lands: a switch under a
   *  covered screen can be undone before the screen is back. */
  it('keeps a code screen that landed on a covered screen while the session was switched away, once it is back', async () => {
    const finishRegistration = registrationHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    await flushEffects();
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);

    mockIsFocused.mockReturnValue(false);
    mockToken = sessionB;
    await rerender({});
    finishRegistration();
    await flushEffects();
    const moveOnOnFocus = focusListeners().at(-1);
    expect(mockNavigate).not.toHaveBeenCalled();

    mockToken = sessionA;
    await rerender({});
    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith(
      'emailRegistrationValidate',
      expect.objectContaining({ emailRegistrationId: 'registration-id', email: EMAIL }),
    );
  });

  /** The requests go through the client of the moment, so a session switched between
   *  the two would register the address on the other account. */
  it('stops between the delete and the register when the session was switched meanwhile', async () => {
    const finishDeletion = deletionHeld();
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();

    mockToken = sessionB;
    await rerender({});
    finishDeletion();
    await flushEffects();

    expect(mockRegistrationInitiate).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(result.current.spinner).toBe(false);
  });

  it('starts nothing from a prompt answered after the session was switched', async () => {
    const { result, rerender } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);

    mockToken = sessionB;
    await rerender({});
    await pressAlertButton('OK');

    expect(mockEmailDelete).not.toHaveBeenCalled();
    expect(result.current.spinner).toBe(false);
  });

  /** Covered, not left: the lock on a resume or a route pushed over the screen. */
  it('waits for its screen to be in front again before moving on, when it is covered as the sequence ends', async () => {
    const finishDeletion = deletionHeld();
    const { result } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();

    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(result.current.spinner).toBe(false);

    const moveOnOnFocus = focusListeners().at(-1);
    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** A newer sequence re-registers the address, so the registration an older one still
   *  owes a covered screen can no longer be validated. */
  it('drops a code screen still owed by an older sequence once a newer one has started', async () => {
    const finishDeletion = deletionHeld();
    const covered = await renderHook(() => useEmailReverification());
    covered.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();
    const moveOnOnFocus = focusListeners().at(-1);
    expect(mockNavigate).not.toHaveBeenCalled();

    mockIsFocused.mockReturnValue(true);
    mockEmailDelete.mockResolvedValue({ data: {} });
    const newer = await renderHook(() => useEmailReverification());
    newer.result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    await act(() => moveOnOnFocus?.());

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('shows nothing on a screen the user left while it was waiting to be in front again', async () => {
    const finishDeletion = deletionHeld();
    const { result, unmount } = await renderHook(() => useEmailReverification());
    result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    mockIsFocused.mockReturnValue(false);
    finishDeletion();
    await flushEffects();
    const removeMoveOn = lastFocusUnsubscribe();
    expect(removeMoveOn).not.toHaveBeenCalled();

    await unmount();

    expect(removeMoveOn).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('leaves every screen put, with the error raised once, when the sequence they wait on fails', async () => {
    const finishDeletion = deletionHeld();
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({
        errors: [{ message: 'Email already taken' }],
        emailRegistrationId: null,
      }),
    );
    const starter = await renderHook(() => useEmailReverification());
    starter.result.current.promptReverification(EMAIL);
    await pressOkAndLeaveRunning();
    const joiner = await renderHook(() => useEmailReverification());
    await flushEffects();

    finishDeletion();
    await flushEffects();

    expect(Alert.alert).toHaveBeenLastCalledWith('Email already taken');
    expect(jest.mocked(Alert.alert).mock.calls).toHaveLength(2);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(starter.result.current.spinner).toBe(false);
    expect(joiner.result.current.spinner).toBe(false);

    /** The slot is free again: the next answer starts a fresh sequence. */
    mockEmailDelete.mockResolvedValue({ data: {} });
    joiner.result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 2);

    expect(mockEmailDelete).toHaveBeenCalledTimes(2);
  });

  it('lets a new sequence start once the previous one has moved on to the code screen', async () => {
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');
    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(2);
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('lets a new sequence start once the previous one has failed', async () => {
    mockEmailDelete.mockRejectedValueOnce(new Error('network down'));
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');
    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK', 1);

    expect(mockEmailDelete).toHaveBeenCalledTimes(2);
    expect(mockRegistrationInitiate).toHaveBeenCalledTimes(1);
  });

  it('leaves the address alone when the prompt is cancelled', async () => {
    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('Cancel');

    expect(mockEmailDelete).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('surfaces a registration error instead of moving on', async () => {
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({
        errors: [{ message: 'Email already taken' }],
        emailRegistrationId: null,
      }),
    );

    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(Alert.alert).toHaveBeenLastCalledWith('Email already taken');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('stays put when no registration id comes back', async () => {
    mockRegistrationInitiate.mockResolvedValue(
      registrationResult({ errors: [], emailRegistrationId: null }),
    );

    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('swallows a failing delete rather than leaving the screen half-navigated', async () => {
    mockEmailDelete.mockRejectedValue(new Error('network down'));

    const { result } = await renderHook(() => useEmailReverification());

    result.current.promptReverification(EMAIL);
    await pressAlertButton('OK');

    expect(mockRegistrationInitiate).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
