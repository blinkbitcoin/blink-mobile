/**
 * Tells whether the app lock is deciding, back from the background, whether to cover the
 * app: the app state wrapper starts a decision on each return and ends it once the lock
 * is raised or let be. A screen that tells how something ended waits for it, since the
 * lock may yet cover the screen, and nothing it shows meanwhile counts as seen.
 *
 * A decision ends at `maxDecisionMs` at the latest, so a keystore that never answers
 * cannot hold back for good what a screen waits to tell. A newer return's decision is
 * never ended by an older one.
 */
type ResumeLockDecision = {
  start: () => () => void;
  isDeciding: () => boolean;
  subscribe: (listener: () => void) => () => void;
  whenDecided: () => Promise<void>;
};

export const createResumeLockDecision = (maxDecisionMs: number): ResumeLockDecision => {
  let decidingReturn: number | undefined;
  let returnCount = 0;
  const listeners = new Set<() => void>();

  const tellListeners = () => {
    for (const listener of listeners) listener();
  };

  const isDeciding = () => decidingReturn !== undefined;

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  /** Starts the decision for a return, and gives what ends it. */
  const start = () => {
    returnCount += 1;
    const thisReturn = returnCount;
    decidingReturn = thisReturn;
    tellListeners();
    let ceiling: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(ceiling);
      if (decidingReturn !== thisReturn) return;
      decidingReturn = undefined;
      tellListeners();
    };
    ceiling = setTimeout(end, maxDecisionMs);
    return end;
  };

  /** Settles at once when no lock is being decided, else on the tick after the decision
   *  ends, so a lock it raised is in front by then. */
  const whenDecided = (): Promise<void> => {
    if (!isDeciding()) return Promise.resolve();
    return new Promise((resolve) => {
      const stop = subscribe(() => {
        if (isDeciding()) return;
        stop();
        setTimeout(resolve, 0);
      });
    });
  };

  return { start, isDeciding, subscribe, whenDecided };
};

/** A keystore read takes well under a second; ten leave room for a slow device. */
const MAX_RESUME_LOCK_DECISION_MS = 10_000;

export const resumeLockDecision = createResumeLockDecision(MAX_RESUME_LOCK_DECISION_MS);
