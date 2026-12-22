import { createExternalStore, useExternalStore } from '@app/utils/external-store';
import { loadJson, saveJson } from '@app/utils/storage';

const DEV_SCENARIO_STORAGE_KEY = 'devScenario';

/**
 * Developer-only Apollo scenario key that lets E2E stories deterministically exercise
 * specific backend error codes and edge states on Local/Staging without polluting
 * production builds. Hard-gated to `__DEV__`: release builds always read `null`.
 */
const store = createExternalStore<string | null>(null);

export const hydrateDevScenario = async (): Promise<void> => {
  if (!__DEV__) return;
  try {
    const saved = await loadJson(DEV_SCENARIO_STORAGE_KEY);
    if (typeof saved === 'string' && saved.length > 0 && store.get() === null) {
      store.set(saved);
    }
  } catch {
    // Ignore storage read errors in dev/test environments.
  }
};

export const getDevScenario = (): string | null => (__DEV__ ? store.get() : null);

export const setDevScenario = (scenario: string | null): void => {
  if (!__DEV__) return;
  console.log('[e2e] scenario', Date.now(), scenario);
  store.set(scenario);
  saveJson(DEV_SCENARIO_STORAGE_KEY, scenario).catch(() => {});
};

export const useDevScenario = (): string | null => useExternalStore(store, getDevScenario);
