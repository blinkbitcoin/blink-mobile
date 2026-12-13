import { variantName } from './flows.mts';
import { normalizeStep, type PendingKind, type PendingStep } from './resolution.mts';

/*
 * What finishes scenarios, rather than what is most frequent: a pending scenario is held back
 * by a few missing pieces (a step pattern no definition has, a text the app lacks, a screen
 * the map cannot reach), and a pattern is worth what it completes. Each variant of a scenario
 * (one per namespace it runs in) counts on its own: a variant missing n pieces gives each of
 * its patterns 1/n, its weighted unlock. The proposer's work queue and pending-steps.md's
 * "closest to ready" are both ranked by it.
 */

/** A scenario variant as far as readiness goes: its name and its pending steps. */
type ScenarioOutcome = {
  readonly namespace: string | null;
  readonly storyId: string;
  readonly slug: string;
  readonly pending: readonly PendingStep[];
};

/** Step patterns a definition can answer; the other pending kinds are the app's or the map's. */
export const PROPOSABLE: ReadonlySet<PendingKind> = new Set(['unmatched', 'declined']);

const PIECES: Readonly<Record<PendingKind, (step: PendingStep) => string>> = {
  unmatched: (step) => normalizeStep(step.step),
  declined: (step) => normalizeStep(step.step),
  'unknown-text': (step) => `text not in app: ${step.detail}`,
  'unknown-fixture': (step) => `fixture not available: ${step.detail}`,
  'unknown-screen': (step) => step.detail,
  'mid-scenario': (step) => step.detail,
  'unproven-absence': (step) => step.detail,
};

/** What holds a scenario back, each once: its step patterns, missing texts and screens. */
export const missingPieces = (outcome: Pick<ScenarioOutcome, 'pending'>): string[] => [
  ...new Set(outcome.pending.map((step) => PIECES[step.kind](step))),
];

/** How many distinct step lines a pending scenario still needs. */
export const missingSteps = (outcome: Pick<ScenarioOutcome, 'pending'>): number =>
  new Set(outcome.pending.map((step) => step.step)).size;

export type Unlock = {
  /** Scenarios it would complete, each counted 1/n when n pieces hold it back. */
  readonly weighted: number;
  /** Scenarios it alone holds back. */
  readonly alone: number;
};

const proposablePieces = (outcome: ScenarioOutcome): Set<string> =>
  new Set(
    outcome.pending
      .filter((step) => PROPOSABLE.has(step.kind))
      .map((step) => normalizeStep(step.step)),
  );

/** The weighted unlock of every proposable pattern of the outcomes. */
export const unlocks = (outcomes: readonly ScenarioOutcome[]): Map<string, Unlock> => {
  const scores = new Map<string, Unlock>();
  for (const outcome of outcomes) {
    const pieces = missingPieces(outcome).length;
    for (const pattern of proposablePieces(outcome)) {
      const before = scores.get(pattern) ?? { weighted: 0, alone: 0 };
      scores.set(pattern, {
        weighted: before.weighted + 1 / pieces,
        alone: before.alone + (pieces === 1 ? 1 : 0),
      });
    }
  }
  return scores;
};

/** The most missing steps a scenario may have to count as close to ready. */
export const CLOSE = 3;

/** Pending scenarios that miss the same pieces, close to ready. */
export type ReadinessGroup = {
  /** The pieces they miss, joined with ` + `. */
  readonly missing: string;
  readonly scenarios: readonly string[];
};

export type Closeness = {
  /** How many steps hold the scenarios back: 1 to CLOSE. */
  readonly steps: number;
  readonly total: number;
  /** By the pieces they miss, the largest group first. */
  readonly groups: readonly ReadinessGroup[];
};

const byGroupSize = (a: ReadinessGroup, b: ReadinessGroup): number =>
  b.scenarios.length - a.scenarios.length || (a.missing < b.missing ? -1 : 1);

const groupsOf = (outcomes: readonly ScenarioOutcome[]): ReadinessGroup[] =>
  [...Map.groupBy(outcomes, (outcome) => missingPieces(outcome).toSorted().join(' + '))]
    .map(([missing, group]) => ({
      missing,
      scenarios: group.map(variantName),
    }))
    .toSorted(byGroupSize);

/** The pending scenarios one, two and three steps from ready, grouped by what they miss. */
export const closestToReady = (outcomes: readonly ScenarioOutcome[]): Closeness[] => {
  const pending = outcomes.filter((outcome) => outcome.pending.length > 0);
  return Array.from({ length: CLOSE }, (_, index) => {
    const close = pending.filter((outcome) => missingSteps(outcome) === index + 1);
    return { steps: index + 1, total: close.length, groups: groupsOf(close) };
  });
};
