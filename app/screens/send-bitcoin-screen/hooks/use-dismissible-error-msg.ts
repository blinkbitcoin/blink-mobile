import { useCallback, useState } from 'react';

/**
 * An error message sheet's visibility: shown while there is an error, until the user
 * dismisses it. Errors are told apart by identity, so a dismissed sheet stays closed
 * while the same error holds, and any new error opens it again, even with the same text.
 *
 * `shown` is the last error there was, so a sheet whose error has just cleared keeps its
 * content while it slides out. `reopen` shows a dismissed error again.
 */
export const useDismissibleErrorMsg = <T extends object>(error: T | undefined) => {
  const [dismissedError, setDismissedError] = useState<T>();
  /** Set during render, as React allows for state that follows a prop. */
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) setLastError(error);

  const dismiss = useCallback(() => setDismissedError(error), [error]);
  const reopen = useCallback(() => setDismissedError(undefined), []);

  return {
    error,
    shown: error ?? lastError,
    isVisible: Boolean(error) && error !== dismissedError,
    dismiss,
    reopen,
  };
};
