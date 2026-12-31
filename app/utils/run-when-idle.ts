export type IdleTask = { cancel: () => void };

/**
 * Runs `task` once the JS thread is idle, and returns a handle to cancel it.
 *
 * The replacement for `InteractionManager.runAfterInteractions`, which React
 * Native 0.88 removed: accessing `InteractionManager` now throws in development
 * and is `undefined` in release builds. React Native points to
 * `requestIdleCallback` instead. Where that is missing (Jest under Node), the
 * task runs on the next macrotask, which keeps the same "not synchronously"
 * contract callers rely on.
 */
export const runWhenIdle = (task: () => void): IdleTask => {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(() => task());
    return { cancel: () => cancelIdleCallback(handle) };
  }

  const timeout = setTimeout(task, 0);
  return { cancel: () => clearTimeout(timeout) };
};
