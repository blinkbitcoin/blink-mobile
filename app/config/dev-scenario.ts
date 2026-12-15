import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only Apollo scenario key that lets E2E stories deterministically exercise
 * specific backend error codes and edge states on Local/Staging without polluting
 * production builds. Hard-gated to `__DEV__`: release builds always read `null`.
 */
const store = createExternalStore<string | null>(null);

export const getDevScenario = (): string | null => (__DEV__ ? store.get() : null);

export const setDevScenario = (scenario: string | null): void => {
  if (!__DEV__) return;
  store.set(scenario);
};

export const useDevScenario = (): string | null => useExternalStore(store, getDevScenario);
