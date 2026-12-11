import { flowName } from './flows.mts';
import type { ScenarioOutcome } from './outcome.mts';
import { type Orphan, orphanReason, staleReason } from './review.mts';
import type { StatusKind } from './status.mts';

/*
 * A scenario runs as one variant per namespace it is classified into, each with its own
 * status. The scenario as a whole is only as far as its worst variant: green only when every
 * variant is green, ready only when every one is ready. A scenario in two or more namespaces
 * is the same behaviour verified in each, so the reports single out the ones whose variants
 * disagree.
 */

/** Statuses from worst to best: a scenario takes the first any of its variants has. */
const RANK: readonly StatusKind[] = [
  'invalid',
  'needs-review',
  'red',
  'pending',
  'blocked',
  'device-only-skipped',
  'device-only',
  'ready',
  'green',
];

/** The status of a scenario whose variants (at least one) have these. */
export const scenarioStatus = (kinds: readonly StatusKind[]): StatusKind =>
  RANK.find((kind) => kinds.includes(kind)) as StatusKind;

/** The variants of each scenario, in order: grouped by flow name. */
export const scenariosOf = (outcomes: readonly ScenarioOutcome[]): ScenarioOutcome[][] => [
  ...Map.groupBy(outcomes, (outcome) => flowName(outcome.storyId, outcome.slug)).values(),
];

/** A scenario in more than one namespace whose variants differ, with each one's status. */
export type DifferingScenario = {
  readonly flow: string;
  readonly area: string;
  /** Namespace → status, in the scenario's namespace order. */
  readonly statuses: Readonly<Record<string, StatusKind>>;
};

export type SameBehaviour = {
  /** Scenarios that run in more than one namespace. */
  readonly scenarios: number;
  /** The namespaces those scenarios run in, in order of first appearance. */
  readonly namespaces: readonly string[];
  readonly differ: readonly DifferingScenario[];
};

const differing = (variants: readonly ScenarioOutcome[]): DifferingScenario => {
  const [first] = variants as [ScenarioOutcome];
  return {
    flow: flowName(first.storyId, first.slug),
    area: first.area,
    statuses: Object.fromEntries(
      variants.map((variant) => [String(variant.namespace), variant.status.kind]),
    ),
  };
};

/** The scenarios verified in several namespaces, and those whose variants end differently. */
export const sameBehaviour = (
  scenarios: readonly (readonly ScenarioOutcome[])[],
): SameBehaviour => {
  const several = scenarios.filter((variants) => variants.length > 1);
  return {
    scenarios: several.length,
    namespaces: [...new Set(several.flat().map((variant) => String(variant.namespace)))],
    differ: several
      .filter((variants) => new Set(variants.map((variant) => variant.status.kind)).size > 1)
      .map(differing),
  };
};

/** A scenario held for review, its variants' namespaces, and why. */
export type ReviewItem = {
  readonly flow: string;
  readonly namespaces: readonly string[];
  readonly reason: string;
};

export type ReviewSummary = {
  /** Scenarios whose reviewed entries went stale (their variants are needs-review). */
  readonly stale: readonly ReviewItem[];
  /** Reviewed entries for no scenario, each with why. */
  readonly orphans: readonly string[];
};

const reviewItem = (variants: readonly ScenarioOutcome[]): ReviewItem[] => {
  const [first] = variants as [ScenarioOutcome];
  if (first.stale === null) return [];
  return [
    {
      flow: flowName(first.storyId, first.slug),
      namespaces: variants.flatMap((variant) =>
        variant.namespace === null ? [] : [variant.namespace],
      ),
      reason: staleReason(first.stale),
    },
  ];
};

export const reviewOf = (
  scenarios: readonly (readonly ScenarioOutcome[])[],
  orphans: readonly Orphan[],
): ReviewSummary => ({
  stale: scenarios.flatMap(reviewItem),
  orphans: orphans.map(orphanReason),
});
