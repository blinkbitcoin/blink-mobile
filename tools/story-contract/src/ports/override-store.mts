import type { Override } from '../domain/override.mts';

/** Where reviewed overrides live. */
export interface OverrideStore {
  load(): Promise<readonly Override[]>;
}
