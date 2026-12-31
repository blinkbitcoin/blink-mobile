const mockInitSettings = jest.fn();
const mockRegister = jest.fn();
const mockUnregister = jest.fn();

jest.mock('react-native-screenguard', () => ({
  initSettings: (...args: readonly unknown[]) => mockInitSettings(...args),
  register: (...args: readonly unknown[]) => mockRegister(...args),
  unregister: (...args: readonly unknown[]) => mockUnregister(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: readonly unknown[]) => mockReportError(...args),
}));

/** The manager keeps its lease count and call queue in module state, so each test
 *  loads a fresh copy. */
const loadModule = (): typeof import('@app/utils/screen-security') => {
  let mod: typeof import('@app/utils/screen-security') | undefined;
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- a fresh module instance (reset the screen count and queue) needs require inside isolateModules
    mod = require('@app/utils/screen-security');
  });
  if (!mod) throw new Error('failed to load screen-security module');
  return mod;
};

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

/** Tracks whether a lease's ready promise has settled, and how. */
const settlementOf = (ready: Promise<void>) => {
  const settled = jest.fn();
  ready.then(
    () => settled('resolved'),
    () => settled('rejected'),
  );
  return settled;
};

// Must match ENABLE_RETRY_DELAY_MS / ENABLE_RETRY_LIMIT in the manager; a change
// there should fail here.
const RETRY_DELAY_MS = 10_000;
const RETRY_LIMIT = 3;
// Must match NATIVE_CALL_TIMEOUT_MS in the manager.
const NATIVE_CALL_TIMEOUT_MS = 5_000;

/** A native call that neither resolves nor rejects, as a wedged bridge would. */
const never = () => new Promise<never>(() => {});

describe('screen-security', () => {
  beforeEach(() => {
    // resetAllMocks (not clear) so a once-implementation left unconsumed by a
    // failing test cannot leak into the next one; defaults are re-applied below.
    jest.resetAllMocks();
    // Fake timers keep a retry scheduled by a rejected registration inert unless
    // the test advances the clock — otherwise a stray timer from one isolated
    // module could fire mid-test in another and pollute the call counts.
    jest.useFakeTimers();
    mockInitSettings.mockResolvedValue(undefined);
    mockRegister.mockResolvedValue(undefined);
    mockUnregister.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('initializes and registers with the given background color, then resolves ready', async () => {
    const { acquireScreenSecurity } = loadModule();

    const lease = acquireScreenSecurity('#000000');
    await lease.ready;

    expect(mockInitSettings).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledWith({ backgroundColor: '#000000' });
  });

  it('unregisters when the last lease releases', async () => {
    const { acquireScreenSecurity } = loadModule();

    const lease = acquireScreenSecurity('#000000');
    await lease.ready;
    await lease.release();

    expect(mockUnregister).toHaveBeenCalledTimes(1);
  });

  /** Back-navigation scenario: the confirm screen is pushed on top of the phrase
   *  screen; its release must not tear down the guard for the phrase screen still
   *  showing the seed words underneath. */
  it('keeps the guard registered when a stacked screen releases', async () => {
    const { acquireScreenSecurity } = loadModule();

    const phrase = acquireScreenSecurity('#000000');
    const confirm = acquireScreenSecurity('#000000'); // pushed on top
    await Promise.all([phrase.ready, confirm.ready]);
    await confirm.release(); // confirm screen unmounts on back-navigation

    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  it('unregisters once the last stacked lease releases', async () => {
    const { acquireScreenSecurity } = loadModule();

    const first = acquireScreenSecurity('#000000');
    const second = acquireScreenSecurity('#000000');
    await Promise.all([first.ready, second.ready]);
    await first.release();
    await second.release();

    expect(mockUnregister).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight registration between concurrent leases', async () => {
    const { acquireScreenSecurity } = loadModule();
    const pendingRegister = deferred<void>();
    mockRegister.mockReturnValueOnce(pendingRegister.promise);

    const first = acquireScreenSecurity('#000000');
    const second = acquireScreenSecurity('#000000');
    await jest.advanceTimersByTimeAsync(0);

    expect(mockRegister).toHaveBeenCalledTimes(1);

    pendingRegister.resolve(undefined);
    await Promise.all([first.ready, second.ready]);
  });

  it('makes no native calls for a lease released before its registration ran', async () => {
    const { acquireScreenSecurity } = loadModule();

    const lease = acquireScreenSecurity('#000000');
    await lease.release();

    expect(mockInitSettings).not.toHaveBeenCalled();
    expect(mockRegister).not.toHaveBeenCalled();
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  /** Replace scenario: one protected screen unmounts as another mounts; the queued
   *  teardown sees the arriving lease and skips the unregister/register churn. */
  it('does not churn the guard when one protected screen replaces another', async () => {
    const { acquireScreenSecurity } = loadModule();

    const leaving = acquireScreenSecurity('#000000');
    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    await Promise.all([releasePromise, arriving.ready]);

    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  /** Theme flip on a mounted screen: the effect releases the old lease and re-acquires
   *  with the new color in the same tick, so the queued teardown cancels itself and no
   *  fresh registration task would run on the lease count alone. The color the guard
   *  was registered with must be tracked, or the native guard keeps the stale color.
   *  The new color is registered over the live guard, never after bringing it down:
   *  the content is still on screen for the frames before the gate re-hides it. */
  it('re-registers in place when a same-tick replace changes the background color', async () => {
    const { acquireScreenSecurity } = loadModule();

    const leaving = acquireScreenSecurity('#ffffff');
    await leaving.ready;

    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    await Promise.all([releasePromise, arriving.ready]);

    expect(mockUnregister).not.toHaveBeenCalled();
    expect(mockRegister).toHaveBeenCalledTimes(2);
    expect(mockRegister).toHaveBeenLastCalledWith({ backgroundColor: '#000000' });
  });

  /** Only a re-registration that exhausts its retries brings the guard down: by then
   *  the gate has long hidden the content, and a guard left up with the stale color
   *  would lie to the next lease about what is registered. The lease fails like any
   *  exhausted cycle. */
  it('brings the guard down and fails the lease once an in-place re-registration is exhausted', async () => {
    const { acquireScreenSecurity } = loadModule();

    const leaving = acquireScreenSecurity('#ffffff');
    await leaving.ready;
    mockRegister.mockRejectedValue(new Error('native failure'));

    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    const arrivingSettled = settlementOf(arriving.ready);
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * RETRY_LIMIT);
    await releasePromise;

    expect(arrivingSettled).toHaveBeenCalledWith('rejected');
    expect(mockUnregister).toHaveBeenCalledTimes(1);
    // Nothing is registered now, so the next lease starts from scratch.
    mockRegister.mockResolvedValue(undefined);
    const next = acquireScreenSecurity('#000000');
    await next.ready;
    expect(mockRegister).toHaveBeenCalledTimes(1 + RETRY_LIMIT + 1 + 1);
  });

  /** The teardown after an exhausted re-registration treats a rejected unregister the
   *  way the last-lease teardown does: reported, and `false` is the recoverable state. */
  it('reports a rejected unregister after an exhausted re-registration and still fails the lease', async () => {
    const { acquireScreenSecurity } = loadModule();

    const leaving = acquireScreenSecurity('#ffffff');
    await leaving.ready;
    mockRegister.mockRejectedValue(new Error('native failure'));
    mockUnregister.mockRejectedValueOnce(new Error('unregister failure'));

    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    const arrivingSettled = settlementOf(arriving.ready);
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * RETRY_LIMIT);
    await releasePromise;

    expect(arrivingSettled).toHaveBeenCalledWith('rejected');
    expect(mockReportError).toHaveBeenCalledWith('Disable screen security', expect.any(Error));
  });

  /** A retry sleep belongs to the cycle of one lease. Releasing another lease must not
   *  cut it short and burn an attempt: popping a screen stacked on a failing one would
   *  otherwise spend the bottom screen's retries early. */
  it("does not cut a lease's retry sleep short when an unrelated lease releases", async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValueOnce(new Error('native failure'));

    const bottom = acquireScreenSecurity('#000000');
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).toHaveBeenCalledTimes(1);

    const top = acquireScreenSecurity('#000000');
    await top.release();
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS);
    await bottom.ready;
    expect(mockRegister).toHaveBeenCalledTimes(2);
  });

  /** A color change can also land while the previous registration is still in flight;
   *  the arriving lease's queued task must re-register behind it with the new color. */
  it('applies a color change that arrives while a registration is in flight', async () => {
    const { acquireScreenSecurity } = loadModule();
    const pendingRegister = deferred<void>();
    const pendingRecolor = deferred<void>();
    mockRegister
      .mockReturnValueOnce(pendingRegister.promise)
      .mockReturnValueOnce(pendingRecolor.promise);

    const leaving = acquireScreenSecurity('#ffffff');
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).toHaveBeenCalledWith({ backgroundColor: '#ffffff' });

    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    const arrivingSettled = settlementOf(arriving.ready);
    pendingRegister.resolve(undefined);
    await jest.advanceTimersByTimeAsync(0);

    // The stale-color registration landed, and the arriving lease is still waiting
    // on the one with its own color: settling it here would mount content that the
    // re-registration is about to pull the guard from under.
    expect(arrivingSettled).not.toHaveBeenCalled();
    expect(mockRegister).toHaveBeenLastCalledWith({ backgroundColor: '#000000' });

    pendingRecolor.resolve(undefined);
    await Promise.all([releasePromise, arriving.ready]);

    expect(mockRegister).toHaveBeenCalledTimes(2);
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  /** A theme flip during a retry sleep. The leaving lease's cycle must not resolve
   *  the arriving lease on the color it was registering with: the gate would mount the
   *  content, and the arriving lease's own task would then pull the guard down under
   *  it to apply the new color. A lease settles only from a registration with its own
   *  color, and a cycle whose lease is gone stops rather than registering for nobody. */
  it('never resolves a new lease on a retry that lands with the old color', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValueOnce(new Error('native failure'));

    const leaving = acquireScreenSecurity('#ffffff');
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).toHaveBeenCalledTimes(1);

    // Automatic dark mode kicks in while the retry sleeps.
    const releasePromise = leaving.release();
    const arriving = acquireScreenSecurity('#000000');
    const arrivingSettled = settlementOf(arriving.ready);
    await Promise.all([releasePromise, arriving.ready]);

    expect(arrivingSettled).toHaveBeenCalledWith('resolved');
    expect(mockRegister).toHaveBeenCalledTimes(2);
    expect(mockRegister).toHaveBeenLastCalledWith({ backgroundColor: '#000000' });
    // Nothing was registered with the stale color, so nothing had to come down.
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  /** A lease acquired after release() but before the queued teardown runs cancels
   *  the teardown at the run-time lease-count check — the guard simply stays on. */
  it('cancels a queued teardown when a lease arrives before it runs', async () => {
    const { acquireScreenSecurity } = loadModule();

    const first = acquireScreenSecurity('#000000');
    await first.ready;

    const releasePromise = first.release();
    const second = acquireScreenSecurity('#000000');
    await Promise.all([releasePromise, second.ready]);

    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(mockUnregister).not.toHaveBeenCalled();
  });

  /** Once the teardown has started, the unregister runs inside the serialized
   *  queue while `registered` still reads true; a lease acquired in that window
   *  must re-register behind the teardown rather than trust a flag that is about
   *  to go stale. */
  it('re-registers when a lease arrives while a teardown is in flight', async () => {
    const { acquireScreenSecurity } = loadModule();
    const pendingUnregister = deferred<void>();

    const first = acquireScreenSecurity('#000000');
    await first.ready;

    mockUnregister.mockReturnValueOnce(pendingUnregister.promise);
    const releasePromise = first.release();
    // Let the queued teardown start and block inside the native unregister.
    await jest.advanceTimersByTimeAsync(0);
    expect(mockUnregister).toHaveBeenCalledTimes(1);

    const second = acquireScreenSecurity('#000000');
    const secondSettled = settlementOf(second.ready);
    await jest.advanceTimersByTimeAsync(0);

    // The guard is mid-teardown: the arriving lease waits, it does not trust the flag.
    expect(secondSettled).not.toHaveBeenCalled();
    expect(mockRegister).toHaveBeenCalledTimes(1);

    pendingUnregister.resolve(undefined);
    await Promise.all([releasePromise, second.ready]);

    expect(mockRegister).toHaveBeenCalledTimes(2);
  });

  it('releases idempotently', async () => {
    const { acquireScreenSecurity } = loadModule();

    const lease = acquireScreenSecurity('#000000');
    await lease.ready;
    await Promise.all([lease.release(), lease.release()]);

    expect(mockUnregister).toHaveBeenCalledTimes(1);
  });

  /** Registration state is tracked separately from the lease count: a rejected
   *  register must not leave the manager claiming protection that was never
   *  installed. */
  it('does not unregister after an exhausted registration, since no guard was installed', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValue(new Error('native failure'));

    const lease = acquireScreenSecurity('#000000');
    const settled = settlementOf(lease.ready);
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * (RETRY_LIMIT + 1));
    expect(settled).toHaveBeenCalledWith('rejected');
    await lease.release();

    expect(mockUnregister).not.toHaveBeenCalled();
  });

  it('starts a fresh registration cycle for the next acquire after exhaustion', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValue(new Error('native failure'));

    const failed = acquireScreenSecurity('#000000');
    const failedSettled = settlementOf(failed.ready);
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * (RETRY_LIMIT + 1));
    expect(failedSettled).toHaveBeenCalledWith('rejected');
    await failed.release();

    mockRegister.mockResolvedValue(undefined);
    const next = acquireScreenSecurity('#000000');
    await next.ready;

    expect(mockRegister).toHaveBeenCalledTimes(1 + RETRY_LIMIT + 1);
  });

  /** The phrase screen's registration is failing and the confirm screen is pushed
   *  before the retries run out. The exhausted cycle must not fail the lease that
   *  joined it: that lease's own cycle runs next and may land the guard, and a
   *  screen on the failure view with the guard on is the state nothing recovers
   *  from. It fails only once its own cycle is exhausted. */
  it('fails a lease that joined a failing cycle only once its own cycle is exhausted', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValue(new Error('native failure'));

    const first = acquireScreenSecurity('#000000');
    const firstSettled = settlementOf(first.ready);
    await jest.advanceTimersByTimeAsync(0);
    const second = acquireScreenSecurity('#000000');
    const secondSettled = settlementOf(second.ready);

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * RETRY_LIMIT);
    expect(firstSettled).toHaveBeenCalledWith('rejected');
    expect(secondSettled).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * RETRY_LIMIT);
    expect(secondSettled).toHaveBeenCalledWith('rejected');
  });

  it('settles a lease that joined a failing cycle from its own cycle', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValue(new Error('native failure'));

    const first = acquireScreenSecurity('#000000');
    const firstSettled = settlementOf(first.ready);
    await jest.advanceTimersByTimeAsync(0);
    const second = acquireScreenSecurity('#000000');
    const secondSettled = settlementOf(second.ready);

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * RETRY_LIMIT);
    expect(firstSettled).toHaveBeenCalledWith('rejected');

    // The guard comes back for the second lease's retry.
    mockRegister.mockResolvedValue(undefined);
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS);

    expect(secondSettled).toHaveBeenCalledWith('resolved');
  });

  it('resolves ready when a retry succeeds, and not before', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValueOnce(new Error('native failure'));

    const lease = acquireScreenSecurity('#000000');
    const settled = settlementOf(lease.ready);
    await jest.advanceTimersByTimeAsync(0);

    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS);

    expect(mockRegister).toHaveBeenCalledTimes(2);
    expect(settled).toHaveBeenCalledWith('resolved');
  });

  /** Every failed attempt is reported as it happens so monitoring sees the failure
   *  onset, not just the exhaustion up to RETRY_LIMIT × RETRY_DELAY later. */
  it('reports each failed attempt and rejects only once they are exhausted', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValue(new Error('native failure'));

    const lease = acquireScreenSecurity('#000000');
    const settled = settlementOf(lease.ready);

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * (RETRY_LIMIT - 1));
    // Initial attempt plus RETRY_LIMIT - 1 retries have failed; one retry left.
    expect(mockRegister).toHaveBeenCalledTimes(RETRY_LIMIT);
    expect(mockReportError).toHaveBeenCalledTimes(RETRY_LIMIT);
    expect(settled).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * 2);

    expect(mockRegister).toHaveBeenCalledTimes(1 + RETRY_LIMIT);
    expect(settled).toHaveBeenCalledWith('rejected');
    expect(mockReportError).toHaveBeenCalledTimes(1 + RETRY_LIMIT);
    expect(mockReportError).toHaveBeenNthCalledWith(1, 'Enable screen security', expect.any(Error));
  });

  it('cancels a pending retry when the last lease releases', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValueOnce(new Error('native failure'));

    const lease = acquireScreenSecurity('#000000');
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).toHaveBeenCalledTimes(1);

    await lease.release();
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS * (RETRY_LIMIT + 1));

    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  /** A rejected register is not the only way initSettings/register can fail: if
   *  initialization itself rejects, the retry starts over from initSettings. */
  it('retries from initSettings when initialization fails', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockInitSettings.mockRejectedValueOnce(new Error('native failure'));

    const lease = acquireScreenSecurity('#000000');
    const settled = settlementOf(lease.ready);
    await jest.advanceTimersByTimeAsync(0);
    expect(mockRegister).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS);

    expect(settled).toHaveBeenCalledWith('resolved');
    expect(mockInitSettings).toHaveBeenCalledTimes(2);
    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  /** A rejected unregister leaves the native state unknown, and no later release can
   *  reach the queue to retry it. If `registered` stayed true, every later acquire
   *  would skip the register and the JS and native states would stay desynced for
   *  the rest of the process — so the next acquire must re-register. The rejection
   *  still propagates so the hook can report it. */
  it('re-registers on the next acquire after a rejected unregister', async () => {
    const { acquireScreenSecurity } = loadModule();

    const first = acquireScreenSecurity('#000000');
    await first.ready;
    mockUnregister.mockRejectedValueOnce(new Error('native failure'));
    await expect(first.release()).rejects.toThrow('native failure');

    const second = acquireScreenSecurity('#000000');
    await second.ready;

    expect(mockRegister).toHaveBeenCalledTimes(2);
  });

  it('keeps processing the queue after a native call rejects', async () => {
    const { acquireScreenSecurity } = loadModule();
    mockRegister.mockRejectedValueOnce(new Error('native failure'));

    const first = acquireScreenSecurity('#000000');
    await jest.advanceTimersByTimeAsync(RETRY_DELAY_MS);
    await first.ready;
    await first.release();

    const second = acquireScreenSecurity('#000000');
    await second.ready;
    await second.release();

    expect(mockRegister).toHaveBeenCalledTimes(3);
    expect(mockUnregister).toHaveBeenCalledTimes(2);
  });
  /** The retries bound rejected calls only: a native call that never settles would
   *  hold the queue for good, leaving every protected screen on its spinner. Each
   *  call is bounded, and a call that runs out of time counts as a failed attempt. */
  describe('a native call that never settles', () => {
    it('fails the attempt whose register never settles and retries it', async () => {
      const { acquireScreenSecurity } = loadModule();
      mockRegister.mockReturnValueOnce(never());

      const lease = acquireScreenSecurity('#000000');
      const settled = settlementOf(lease.ready);
      await jest.advanceTimersByTimeAsync(NATIVE_CALL_TIMEOUT_MS + RETRY_DELAY_MS);

      expect(settled).toHaveBeenCalledWith('resolved');
      expect(mockRegister).toHaveBeenCalledTimes(2);
      expect(mockReportError).toHaveBeenCalledWith('Enable screen security', expect.any(Error));
    });

    it('fails the attempt whose initSettings never settles and retries it', async () => {
      const { acquireScreenSecurity } = loadModule();
      mockInitSettings.mockReturnValueOnce(never());

      const lease = acquireScreenSecurity('#000000');
      const settled = settlementOf(lease.ready);
      await jest.advanceTimersByTimeAsync(NATIVE_CALL_TIMEOUT_MS + RETRY_DELAY_MS);

      expect(settled).toHaveBeenCalledWith('resolved');
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });

    it('rejects the lease once every attempt has run out of time, and frees the queue', async () => {
      const { acquireScreenSecurity } = loadModule();
      mockRegister.mockImplementation(never);

      const stuck = acquireScreenSecurity('#000000');
      const settled = settlementOf(stuck.ready);
      await jest.advanceTimersByTimeAsync(
        NATIVE_CALL_TIMEOUT_MS * (RETRY_LIMIT + 1) + RETRY_DELAY_MS * RETRY_LIMIT,
      );
      expect(settled).toHaveBeenCalledWith('rejected');
      await stuck.release();

      mockRegister.mockResolvedValue(undefined);
      const next = acquireScreenSecurity('#000000');
      await jest.advanceTimersByTimeAsync(0);
      await next.ready;

      expect(mockRegister).toHaveBeenCalledTimes(RETRY_LIMIT + 2);
    });

    it('lets the next lease register after an unregister that never settles', async () => {
      const { acquireScreenSecurity } = loadModule();

      const first = acquireScreenSecurity('#000000');
      await first.ready;
      mockUnregister.mockReturnValueOnce(never());
      const released = first.release();
      const releaseSettled = jest.fn();
      released.then(
        () => releaseSettled('resolved'),
        () => releaseSettled('rejected'),
      );
      await jest.advanceTimersByTimeAsync(NATIVE_CALL_TIMEOUT_MS);
      expect(releaseSettled).toHaveBeenCalledWith('rejected');

      const second = acquireScreenSecurity('#000000');
      await jest.advanceTimersByTimeAsync(0);
      await second.ready;

      expect(mockRegister).toHaveBeenCalledTimes(2);
    });
  });
});
