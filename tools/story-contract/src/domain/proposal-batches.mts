import { flowName } from './flows.mts';
import { contentHash } from './hash.mts';
import { normalizeStep, type ScenarioOutcome } from './report.mts';
import type { PendingKind } from './resolution.mts';

/*
 * The work queue of the LLM-assisted proposer: the pending step patterns, most frequent
 * first (the order of pending-steps.md), each with a few real lines and the scenarios they
 * come from, cut into batches of a fixed size. Text the app lacks is not a step to propose,
 * so only unmatched and declined steps count.
 */

const PROPOSABLE: ReadonlySet<PendingKind> = new Set(['unmatched', 'declined']);

/** How many lines and scenarios of a pattern a batch shows the model. */
export const EXAMPLE_LINES = 3;
export const EXAMPLE_SCENARIOS = 2;

export type ScenarioRef = {
  readonly storyId: string;
  readonly area: string;
  readonly slug: string;
  readonly name: string;
  /** `<story id>--<slug>`: the scenario's flow and override name. */
  readonly key: string;
};

export type PendingPattern = {
  readonly pattern: string;
  readonly count: number;
  readonly lines: readonly string[];
  readonly scenarios: readonly ScenarioRef[];
};

export type ProposalBatch = { readonly name: string; readonly patterns: readonly PendingPattern[] };

type Hit = { readonly line: string; readonly scenario: ScenarioRef };

const hitsOf = (outcome: ScenarioOutcome): Hit[] => {
  const scenario: ScenarioRef = {
    storyId: outcome.storyId,
    area: outcome.area,
    slug: outcome.slug,
    name: outcome.scenario,
    key: flowName(outcome.storyId, outcome.slug),
  };
  return outcome.pending
    .filter((step) => PROPOSABLE.has(step.kind))
    .map((step) => ({ line: step.step, scenario }));
};

const firstUnique = <T,>(items: readonly T[], key: (item: T) => string, max: number): T[] =>
  items
    .filter((item, index) => items.findIndex((other) => key(other) === key(item)) === index)
    .slice(0, max);

const byCountThenText = (a: PendingPattern, b: PendingPattern): number =>
  b.count - a.count || (a.pattern < b.pattern ? -1 : 1);

/** The pending patterns of the outcomes, optionally of one area, most frequent first. */
export const pendingPatterns = (
  outcomes: readonly ScenarioOutcome[],
  area: string | null,
): PendingPattern[] => {
  const hits = outcomes.filter((outcome) => area === null || outcome.area === area).flatMap(hitsOf);
  return [...Map.groupBy(hits, (hit) => normalizeStep(hit.line))]
    .map(([pattern, group]) => ({
      pattern,
      count: group.length,
      lines: firstUnique(group, (hit) => hit.line, EXAMPLE_LINES).map((hit) => hit.line),
      scenarios: firstUnique(group, (hit) => hit.scenario.key, EXAMPLE_SCENARIOS).map(
        (hit) => hit.scenario,
      ),
    }))
    .toSorted(byCountThenText);
};

/** A batch's name: stable for the same patterns, so a re-run maps to the same files. */
export const batchName = (patterns: readonly PendingPattern[]): string =>
  `llm-${contentHash(patterns.map((item) => item.pattern).join('\n')).slice(7, 15)}`;

export type BatchPlan = { readonly top: number; readonly size: number };

/** The first `top` patterns, in batches of `size`. */
export const planBatches = (
  patterns: readonly PendingPattern[],
  { top, size }: BatchPlan,
): ProposalBatch[] => {
  const chosen = patterns.slice(0, top);
  const batches: ProposalBatch[] = [];
  for (let start = 0; start < chosen.length; start += size) {
    const group = chosen.slice(start, start + size);
    batches.push({ name: batchName(group), patterns: group });
  }
  return batches;
};

/** Every scenario a batch shows, each once, in order. */
export const batchScenarios = (batch: ProposalBatch): ScenarioRef[] =>
  firstUnique(
    batch.patterns.flatMap((item) => item.scenarios),
    (scenario) => scenario.key,
    Number.POSITIVE_INFINITY,
  );
