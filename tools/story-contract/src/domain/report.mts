import { flowName } from './flows.mts';
import type { ExecutionPlan } from './ir.mts';
import { type Closeness, closestToReady, type Unlock, unlocks } from './readiness.mts';
import { describePending, normalizeStep, type PendingStep } from './resolution.mts';
import type { Status, StatusKind } from './status.mts';

/** What resolving one scenario came to: its status, and its plan unless it is pending. */
export type ScenarioOutcome = {
  readonly storyId: string;
  readonly area: string;
  /** Its namespace (`unclassified` when nothing classified it), or null when there are none. */
  readonly namespace: string | null;
  /** What classified it: `overlay`, `rule: <name>`, or null. */
  readonly classifiedBy: string | null;
  readonly scenario: string;
  readonly slug: string;
  readonly status: Status;
  readonly plan: ExecutionPlan | null;
  readonly pending: readonly PendingStep[];
  /** Which resolver answered (`library`, `override <file>`), or null when none did. */
  readonly by: string | null;
};

/** The statuses compiling gives, in the order reports show them. */
export const COMPILE_STATUSES = ['ready', 'device-only', 'blocked', 'pending'] as const;

export type CompileStatus = (typeof COMPILE_STATUSES)[number];

export type ReportRow = {
  readonly id: string;
  readonly area: string;
  readonly namespace: string | null;
  readonly classifiedBy: string | null;
  readonly scenario: string;
  readonly flow: string;
  readonly status: StatusKind;
  readonly reason: string;
  readonly by: string | null;
  /** Every step that holds a pending scenario back, with why; empty for any other. */
  readonly pending: readonly string[];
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
  /** `overlay` and `rule: <name>`, with their counts, the most first. */
  readonly by: readonly { readonly by: string; readonly count: number }[];
  /** The flows of the scenarios nothing classified. */
  readonly unclassified: readonly string[];
};

/** A pending pattern with what it would complete (`readiness.mts`) and how often it occurs. */
export type UnlockTally = Unlock & Tally;

/** The one report model every reporter renders. */
export type StatusReport = {
  readonly rows: readonly ReportRow[];
  readonly areas: readonly AreaCounts[];
  readonly total: AreaCounts;
  /** Counts by namespace (`area` names it); empty for a consumer without namespaces. */
  readonly namespaces: readonly AreaCounts[];
  readonly classification: ClassificationSummary;
  readonly patterns: readonly Tally[];
  readonly unknownTexts: readonly Tally[];
  /** Navigation steps the app map could not plan, by its reason and the screen named. */
  readonly unknownScreens: readonly Tally[];
  /** The pending scenarios one to three steps from ready, grouped by what they miss. */
  readonly closest: readonly Closeness[];
  /** The pending patterns by the scenarios they would complete, the most first. */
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

const countArea = (area: string, outcomes: readonly ScenarioOutcome[]): AreaCounts => {
  const counts = Object.fromEntries(
    COMPILE_STATUSES.map((status) => [
      status,
      outcomes.filter((outcome) => outcome.status.kind === status).length,
    ]),
  ) as Record<CompileStatus, number>;
  return { area, total: outcomes.length, counts };
};

const toRow = (outcome: ScenarioOutcome): ReportRow => ({
  id: outcome.storyId,
  area: outcome.area,
  namespace: outcome.namespace,
  classifiedBy: outcome.classifiedBy,
  scenario: outcome.scenario,
  flow: flowName(outcome.storyId, outcome.slug),
  status: outcome.status.kind,
  reason: outcome.status.reason,
  by: outcome.by,
  pending: outcome.pending.map(describePending),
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

const pendingHits = (outcomes: readonly ScenarioOutcome[], kinds: readonly PendingStep['kind'][]) =>
  outcomes.flatMap((outcome) =>
    outcome.pending
      .filter((step) => kinds.includes(step.kind))
      .map((step) => ({ step, story: outcome.storyId })),
  );

const countBy = (
  outcomes: readonly ScenarioOutcome[],
  key: (outcome: ScenarioOutcome) => string,
): AreaCounts[] => [...Map.groupBy(outcomes, key)].map(([name, group]) => countArea(name, group));

const classificationOf = (outcomes: readonly ScenarioOutcome[]): ClassificationSummary => {
  const named = outcomes.filter((outcome) => outcome.namespace !== null);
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

export const buildReport = (outcomes: readonly ScenarioOutcome[]): StatusReport => {
  const areas = countBy(outcomes, (outcome) => outcome.area);
  const patterns = tally(
    pendingHits(outcomes, ['unmatched', 'declined']).map(({ step, story }) => ({
      key: normalizeStep(step.step),
      story,
    })),
  );
  return {
    rows: outcomes.map(toRow),
    areas,
    total: countArea('all', outcomes),
    namespaces: countBy(
      outcomes.filter((outcome) => outcome.namespace !== null),
      (outcome) => outcome.namespace as string,
    ),
    classification: classificationOf(outcomes),
    patterns,
    unknownTexts: tally(
      pendingHits(outcomes, ['unknown-text']).map(({ step, story }) => ({
        key: step.detail,
        story,
      })),
    ),
    unknownScreens: tally(
      pendingHits(outcomes, ['unknown-screen']).map(({ step, story }) => ({
        key: step.detail,
        story,
      })),
    ),
    closest: closestToReady(outcomes),
    unlocks: unlockTallies(patterns, outcomes),
  };
};
