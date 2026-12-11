import { flowName } from './flows.mts';
import type { PlanFixture } from './ir.mts';
import type { ScenarioOutcome } from './outcome.mts';
import { type Closeness, closestToReady, type Unlock, unlocks } from './readiness.mts';
import { describePending, normalizeStep, type PendingStep } from './resolution.mts';
import type { Orphan, Stale } from './review.mts';
import type { StatusKind } from './status.mts';
import {
  type ReviewSummary,
  reviewOf,
  type SameBehaviour,
  sameBehaviour,
  scenarioStatus,
  scenariosOf,
} from './variants.mts';

export type { ScenarioOutcome };

/** The statuses compiling gives, in the order reports show them. */
export const COMPILE_STATUSES = [
  'ready',
  'device-only',
  'blocked',
  'pending',
  'needs-review',
  'invalid',
] as const;

export type CompileStatus = (typeof COMPILE_STATUSES)[number];

/** One variant: a scenario in one namespace (`kind`, null for a consumer without any). */
export type ReportRow = {
  readonly id: string;
  readonly kind: string | null;
  readonly area: string;
  readonly classifiedBy: string | null;
  readonly scenario: string;
  readonly flow: string;
  readonly status: StatusKind;
  /** Why it is not ready: every pending step, the requirements, or the stale entry. */
  readonly reasons: readonly string[];
  readonly by: string | null;
  readonly fixture: PlanFixture;
  readonly stale: Stale | null;
};

export type AreaCounts = {
  readonly area: string;
  readonly total: number;
  readonly counts: Readonly<Record<CompileStatus, number>>;
};

/** A pending step pattern (or unknown text), how often it occurs, and a few stories with it. */
export type Tally = {
  readonly text: string;
  readonly count: number;
  readonly stories: readonly string[];
};

/** How the scenarios came by their namespaces: by what, how many, and which none did. */
export type ClassificationSummary = {
  /** `overlay` and `rule: <name>`, with their scenario counts, the most first. */
  readonly by: readonly { readonly by: string; readonly count: number }[];
  /** The flows of the scenarios nothing classified. */
  readonly unclassified: readonly string[];
};

/** A pending pattern with what it would complete (`readiness.mts`) and how often it occurs. */
export type UnlockTally = Unlock & Tally;

/** An area's variants counted by namespace, for per-namespace columns. */
export type AreaNamespaces = { readonly area: string; readonly namespaces: readonly AreaCounts[] };

/** The one report model every reporter renders. */
export type StatusReport = {
  /** One per variant. */
  readonly rows: readonly ReportRow[];
  /** Scenarios by area, each at its worst variant's status (`variants.mts`). */
  readonly areas: readonly AreaCounts[];
  readonly total: AreaCounts;
  /** Every variant, by its own status. */
  readonly variants: AreaCounts;
  /** Variants by namespace (`area` names it); empty for a consumer without namespaces. */
  readonly namespaces: readonly AreaCounts[];
  /** Each area's variants by namespace; empty for a consumer without namespaces. */
  readonly areaNamespaces: readonly AreaNamespaces[];
  /** The scenarios verified in several namespaces, and those whose variants differ. */
  readonly sameBehaviour: SameBehaviour;
  readonly classification: ClassificationSummary;
  /** Scenarios held for review, and reviewed entries for no scenario. */
  readonly review: ReviewSummary;
  readonly patterns: readonly Tally[];
  readonly unknownTexts: readonly Tally[];
  /** Navigation steps the app map could not plan, by its reason and the screen named. */
  readonly unknownScreens: readonly Tally[];
  /** The pending variants one to three steps from ready, grouped by what they miss. */
  readonly closest: readonly Closeness[];
  /** The pending patterns by the variants they would complete, the most first. */
  readonly unlocks: readonly UnlockTally[];
};

const EXAMPLES = 3;

export { normalizeStep };

type Hit = { readonly key: string; readonly story: string };

const byCountThenText = (a: Tally, b: Tally): number => {
  if (a.count !== b.count) return b.count - a.count;
  return a.text < b.text ? -1 : 1;
};

export const tally = (hits: readonly Hit[]): Tally[] => {
  const groups = Map.groupBy(hits, (hit) => hit.key);
  return [...groups]
    .map(([text, group]) => ({
      text,
      count: group.length,
      stories: [...new Set(group.map((hit) => hit.story))].slice(0, EXAMPLES),
    }))
    .toSorted(byCountThenText);
};

const countKinds = (area: string, kinds: readonly StatusKind[]): AreaCounts => {
  const counts = Object.fromEntries(
    COMPILE_STATUSES.map((status) => [status, kinds.filter((kind) => kind === status).length]),
  ) as Record<CompileStatus, number>;
  return { area, total: kinds.length, counts };
};

const countArea = (area: string, outcomes: readonly ScenarioOutcome[]): AreaCounts =>
  countKinds(
    area,
    outcomes.map((outcome) => outcome.status.kind),
  );

const countScenarios = (area: string, scenarios: readonly (readonly ScenarioOutcome[])[]) =>
  countKinds(
    area,
    scenarios.map((variants) => scenarioStatus(variants.map((variant) => variant.status.kind))),
  );

const reasonsOf = (outcome: ScenarioOutcome): string[] => {
  if (outcome.pending.length > 0) return outcome.pending.map(describePending);
  return outcome.status.reason === '' ? [] : [outcome.status.reason];
};

const toRow = (outcome: ScenarioOutcome): ReportRow => ({
  id: outcome.storyId,
  kind: outcome.namespace,
  area: outcome.area,
  classifiedBy: outcome.classifiedBy,
  scenario: outcome.scenario,
  flow: flowName(outcome.storyId, outcome.slug),
  status: outcome.status.kind,
  reasons: reasonsOf(outcome),
  by: outcome.by,
  fixture: outcome.fixture,
  stale: outcome.stale,
});

/** The patterns' tallies with their unlock, ranked by it; a stable sort keeps ties by count. */
const unlockTallies = (
  patterns: readonly Tally[],
  outcomes: readonly ScenarioOutcome[],
): UnlockTally[] => {
  const scores = unlocks(outcomes);
  return patterns
    .map((item) => ({ ...item, ...(scores.get(item.text) as Unlock) }))
    .toSorted((a, b) => b.weighted - a.weighted);
};

const pendingTally = (
  outcomes: readonly ScenarioOutcome[],
  kinds: readonly PendingStep['kind'][],
  key: (step: PendingStep) => string,
) =>
  tally(
    outcomes.flatMap((outcome) =>
      outcome.pending
        .filter((step) => kinds.includes(step.kind))
        .map((step) => ({ key: key(step), story: outcome.storyId })),
    ),
  );

const namespaced = (outcomes: readonly ScenarioOutcome[]): AreaCounts[] =>
  [
    ...Map.groupBy(
      outcomes.filter((outcome) => outcome.namespace !== null),
      (outcome) => outcome.namespace as string,
    ),
  ].map(([name, group]) => countArea(name, group));

const classificationOf = (scenarios: readonly ScenarioOutcome[]): ClassificationSummary => {
  const named = scenarios.filter((outcome) => outcome.namespace !== null);
  const by = [...Map.groupBy(named, (outcome) => outcome.classifiedBy ?? '')]
    .filter(([name]) => name !== '')
    .map(([name, group]) => ({ by: name, count: group.length }))
    .toSorted((a, b) => b.count - a.count);
  return {
    by,
    unclassified: named
      .filter((outcome) => outcome.classifiedBy === null)
      .map((outcome) => flowName(outcome.storyId, outcome.slug)),
  };
};

const byArea = <Value,>(
  outcomes: readonly ScenarioOutcome[],
  each: (area: string, group: ScenarioOutcome[]) => Value,
): Value[] =>
  [...Map.groupBy(outcomes, (outcome) => outcome.area)].map(([area, group]) => each(area, group));

/** The report over every variant, and the reviewed entries that are for no scenario. */
export const buildReport = (
  outcomes: readonly ScenarioOutcome[],
  orphans: readonly Orphan[] = [],
): StatusReport => {
  const scenarios = scenariosOf(outcomes);
  const patterns = pendingTally(outcomes, ['unmatched', 'declined'], (step) =>
    normalizeStep(step.step),
  );
  const named = outcomes.some((outcome) => outcome.namespace !== null);
  return {
    rows: outcomes.map(toRow),
    areas: byArea(outcomes, (area, group) => countScenarios(area, scenariosOf(group))),
    total: countScenarios('all', scenarios),
    variants: countArea('all', outcomes),
    namespaces: namespaced(outcomes),
    areaNamespaces: named
      ? byArea(outcomes, (area, group) => ({ area, namespaces: namespaced(group) }))
      : [],
    sameBehaviour: sameBehaviour(scenarios),
    classification: classificationOf(scenarios.map((variants) => variants[0] as ScenarioOutcome)),
    review: reviewOf(scenarios, orphans),
    patterns,
    unknownTexts: pendingTally(outcomes, ['unknown-text'], (step) => step.detail),
    unknownScreens: pendingTally(outcomes, ['unknown-screen'], (step) => step.detail),
    closest: closestToReady(outcomes),
    unlocks: unlockTallies(patterns, outcomes),
  };
};
