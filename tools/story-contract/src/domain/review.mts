/*
 * Reviewed data pinned to a scenario's hash (a namespace overlay entry, an override) goes
 * stale when the scenario changes upstream. That never fails a compile: the scenario's
 * variants are `needs-review`, with no flow, until someone reviews the entry again and
 * updates its hash. An entry for a scenario that is gone is listed the same way.
 */

/** What kind of reviewed data went stale: a classification or a plan. */
export type StaleKind = 'classification' | 'override';

/** A reviewed entry whose scenario has changed since: what it is, and the hashes. */
export type Stale = {
  readonly kind: StaleKind;
  /** Names the entry: `the namespace overlay's <key>`, `override <file>`. */
  readonly entry: string;
  /** The hash it was reviewed against. */
  readonly was: string;
  /** The scenario's hash now. */
  readonly now: string;
};

export const staleReason = (stale: Stale): string =>
  `${stale.entry} was reviewed against ${stale.was}, but the scenario is now ${stale.now}: review it again and update its hash`;

/** A reviewed entry no scenario has any more (renamed or removed upstream). */
export type Orphan = { readonly entry: string };

export const orphanReason = (orphan: Orphan): string =>
  `${orphan.entry} is for no scenario (renamed or removed upstream?): review it, then move or delete it`;
