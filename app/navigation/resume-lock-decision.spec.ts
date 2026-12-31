import { createResumeLockDecision } from '@app/navigation/resume-lock-decision';

const MAX_DECISION_MS = 10_000;

describe('createResumeLockDecision', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('decides nothing until a return starts a decision', () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);

    expect(decision.isDeciding()).toBe(false);
  });

  it('decides from the start of a return until it ends, telling each change', () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    const listener = jest.fn();
    decision.subscribe(listener);

    const end = decision.start();
    expect(decision.isDeciding()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    end();
    expect(decision.isDeciding()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('ends a decision once, however often it is ended', () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    const listener = jest.fn();
    decision.subscribe(listener);

    const end = decision.start();
    end();
    end();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("never ends a newer return's decision with an older one's end", () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    const endOlder = decision.start();
    const endNewer = decision.start();

    endOlder();
    expect(decision.isDeciding()).toBe(true);

    endNewer();
    expect(decision.isDeciding()).toBe(false);
  });

  it('ends a decision that is never ended once its longest wait is up', () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    decision.start();

    jest.advanceTimersByTime(MAX_DECISION_MS - 1);
    expect(decision.isDeciding()).toBe(true);

    jest.advanceTimersByTime(1);
    expect(decision.isDeciding()).toBe(false);
  });

  it("doesn't end a newer return's decision at an older one's longest wait", () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    decision.start();
    jest.advanceTimersByTime(MAX_DECISION_MS / 2);
    decision.start();

    jest.advanceTimersByTime(MAX_DECISION_MS / 2);

    expect(decision.isDeciding()).toBe(true);
  });

  it('tells nothing more to a listener that stopped listening', () => {
    const decision = createResumeLockDecision(MAX_DECISION_MS);
    const listener = jest.fn();
    const stop = decision.subscribe(listener);

    stop();
    decision.start();

    expect(listener).not.toHaveBeenCalled();
  });

  describe('waiting for the decision', () => {
    it('settles at once when no lock is being decided', async () => {
      const decision = createResumeLockDecision(MAX_DECISION_MS);

      await expect(decision.whenDecided()).resolves.toBeUndefined();
    });

    it('settles on the tick after the decision ends, not before', async () => {
      const decision = createResumeLockDecision(MAX_DECISION_MS);
      const end = decision.start();
      const onDecided = jest.fn();
      const decided = decision.whenDecided().then(onDecided);

      await Promise.resolve();
      expect(onDecided).not.toHaveBeenCalled();
      end();
      await Promise.resolve();
      expect(onDecided).not.toHaveBeenCalled();

      jest.advanceTimersByTime(0);
      await decided;
      expect(onDecided).toHaveBeenCalledTimes(1);
    });

    it('settles once a decision that is never ended reaches its longest wait', async () => {
      const decision = createResumeLockDecision(MAX_DECISION_MS);
      decision.start();
      const onDecided = jest.fn();
      const decided = decision.whenDecided().then(onDecided);

      jest.advanceTimersByTime(MAX_DECISION_MS);
      jest.runOnlyPendingTimers();
      await decided;

      expect(onDecided).toHaveBeenCalledTimes(1);
    });
  });
});
