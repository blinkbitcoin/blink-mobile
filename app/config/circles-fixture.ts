import { createExternalStore, useExternalStore } from '@app/utils/external-store';

/**
 * Developer-only switch that supplies deterministic `welcomeProfile` counts for the
 * `Circles` GraphQL query on dev builds talking to Local/Staging, so My Circles E2E
 * stories can run without backend referral seeding. Hard-gated to `__DEV__`: release
 * builds always read `Off`.
 */
export const CirclesFixtureMode = {
  Off: 'off',
  Active: 'active',
  Quiet: 'quiet',
} as const;

export type CirclesFixtureMode = (typeof CirclesFixtureMode)[keyof typeof CirclesFixtureMode];

export const CIRCLES_FIXTURE_MODES: readonly CirclesFixtureMode[] = [
  CirclesFixtureMode.Off,
  CirclesFixtureMode.Active,
  CirclesFixtureMode.Quiet,
];

const store = createExternalStore<CirclesFixtureMode>(CirclesFixtureMode.Off);

export const getCirclesFixtureMode = (): CirclesFixtureMode =>
  __DEV__ ? store.get() : CirclesFixtureMode.Off;

export const setCirclesFixtureMode = (mode: CirclesFixtureMode): void => {
  if (!__DEV__) return;
  store.set(mode);
};

export const useCirclesFixtureMode = (): CirclesFixtureMode =>
  useExternalStore(store, getCirclesFixtureMode);
