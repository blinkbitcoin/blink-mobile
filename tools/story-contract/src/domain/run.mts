import { variantName } from './flows.mts';
import type { ExecutionPlan } from './ir.mts';
import type { ScenarioOutcome } from './outcome.mts';
import { categoryOf } from './requirements.mts';
import type { Status } from './status.mts';

/*
 * A run of the compiled flows: which variants run (ready ones, and device-only ones when a
 * physical device is attached), which are skipped and why, and what each that ran came to.
 * A device-only variant skipped for want of a device is warned about loudly and never counts
 * as green; a variant that is pending, blocked or needs review does not run at all.
 */

/**
 * What one flow came to on the device. A failure of the device or the runner itself (the
 * device went offline, the runner's driver died), not of an assertion, is `infrastructure`:
 * worth running again, where a failed assertion never is.
 */
export type FlowVerdict = {
  readonly passed: boolean;
  readonly message: string;
  readonly infrastructure: boolean;
  /** Where the runner kept what a failed flow left (screenshots, logs), when it kept any. */
  readonly artifacts?: string;
  /** What the flow matched but warns about, such as text only in another case. */
  readonly warnings?: readonly string[];
};

export type RunPick = {
  /** Every variant that runs, by its variant name. */
  readonly run: readonly RunVariant[];
  /** Device-only variants skipped because no physical device is attached. */
  readonly deviceSkipped: readonly ScenarioOutcome[];
  /** How many variants of each other status were left out. */
  readonly held: Readonly<Record<string, number>>;
};

export type RunVariant = {
  readonly name: string;
  readonly outcome: ScenarioOutcome;
  readonly plan: ExecutionPlan;
};

const runnable = (outcome: ScenarioOutcome, hasDevice: boolean): boolean =>
  outcome.plan !== null &&
  (outcome.status.kind === 'ready' || (hasDevice && outcome.status.kind === 'device-only'));

const count = (outcomes: readonly ScenarioOutcome[]): Record<string, number> => {
  const held: Record<string, number> = {};
  for (const { status } of outcomes) held[status.kind] = (held[status.kind] ?? 0) + 1;
  return held;
};

/** The variants a run takes, given whether a physical device is attached. */
export const pickRunnable = (outcomes: readonly ScenarioOutcome[], hasDevice: boolean): RunPick => {
  const run = outcomes.filter((outcome) => runnable(outcome, hasDevice));
  const deviceSkipped = outcomes.filter(
    (outcome) => !hasDevice && outcome.status.kind === 'device-only',
  );
  const rest = outcomes.filter(
    (outcome) => !run.includes(outcome) && !deviceSkipped.includes(outcome),
  );
  return {
    run: run.map((outcome) => ({
      name: variantName(outcome),
      outcome,
      plan: outcome.plan as ExecutionPlan,
    })),
    deviceSkipped,
    held: count(rest),
  };
};

/** The physical-device requirements of the skipped variants, each with how many need it. */
const deviceNeeds = (skipped: readonly ScenarioOutcome[]): string => {
  const totals = new Map<string, number>();
  const kinds = skipped.flatMap((outcome) => outcome.plan?.requirements ?? []);
  for (const { kind } of kinds)
    if (categoryOf(kind) === 'physical-device') totals.set(kind, (totals.get(kind) ?? 0) + 1);
  return [...totals].map(([kind, total]) => `${kind} ${total}`).join(', ');
};

/** The loud warning for device-only variants skipped, or null when none were. */
export const deviceWarning = (skipped: readonly ScenarioOutcome[]): string | null =>
  skipped.length === 0
    ? null
    : `WARNING: ${skipped.length} device-only variant(s) skipped, no physical device attached ` +
      `(${deviceNeeds(skipped)}); they never count as green: ${skipped.map(variantName).join(', ')}`;

/** A variant's run status from its verdict; a flow the runner did not report is red. */
export const runStatus = (verdict: FlowVerdict | undefined): Status =>
  verdict === undefined
    ? { kind: 'red', reason: 'the runner reported nothing for this flow' }
    : verdict.passed
      ? { kind: 'green', reason: '' }
      : { kind: 'red', reason: verdict.message };
