import { flowName } from './flows.mts';
import type { ExecutionPlan } from './ir.mts';
import type { PendingStep } from './resolution.mts';
import type { Status, StatusKind } from './status.mts';

/** What resolving one scenario came to: its status, and its plan unless it is pending. */
export type ScenarioOutcome = {
  readonly storyId: string;
  readonly area: string;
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
  readonly scenario: string;
  readonly flow: string;
  readonly status: StatusKind;
  readonly reason: string;
  readonly by: string | null;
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

/** The one report model every reporter renders. */
export type StatusReport = {
  readonly rows: readonly ReportRow[];
  readonly areas: readonly AreaCounts[];
  readonly total: AreaCounts;
  readonly patterns: readonly Tally[];
  readonly unknownTexts: readonly Tally[];
  /** Navigation steps the app map could not plan, by its reason and the screen named. */
  readonly unknownScreens: readonly Tally[];
};

const EXAMPLES = 3;

/** A step with its quoted text replaced, so `I tap "Send"` and `I tap "Back"` group together. */
export const normalizeStep = (step: string): string => step.replace(/"[^"]*"/g, '"X"');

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
  scenario: outcome.scenario,
  flow: flowName(outcome.storyId, outcome.slug),
  status: outcome.status.kind,
  reason: outcome.status.reason,
  by: outcome.by,
});

const pendingHits = (outcomes: readonly ScenarioOutcome[], kinds: readonly PendingStep['kind'][]) =>
  outcomes.flatMap((outcome) =>
    outcome.pending
      .filter((step) => kinds.includes(step.kind))
      .map((step) => ({ step, story: outcome.storyId })),
  );

export const buildReport = (outcomes: readonly ScenarioOutcome[]): StatusReport => {
  const areas = [...Map.groupBy(outcomes, (outcome) => outcome.area)].map(([area, group]) =>
    countArea(area, group),
  );
  return {
    rows: outcomes.map(toRow),
    areas,
    total: countArea('all', outcomes),
    patterns: tally(
      pendingHits(outcomes, ['unmatched', 'declined']).map(({ step, story }) => ({
        key: normalizeStep(step.step),
        story,
      })),
    ),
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
  };
};
