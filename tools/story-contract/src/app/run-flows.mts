import type { ExecutionPlan } from '../domain/ir.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import { pickRunnable, type RunPick, type RunVariant, runStatus } from '../domain/run.mts';
import type { Status } from '../domain/status.mts';
import type { DeviceProbe } from '../ports/device-probe.mts';
import type { FlowRunner } from '../ports/flow-runner.mts';

export type RunFlowsDeps = {
  readonly runner: FlowRunner;
  readonly probe: DeviceProbe;
  /** Told what runs and what is skipped, before the run starts. */
  readonly announce: (pick: RunPick) => void;
};

export type RunRow = { readonly variant: RunVariant; readonly status: Status };

export type RunResult = {
  readonly pick: RunPick;
  /** One per variant that ran: green or red. */
  readonly rows: readonly RunRow[];
};

/**
 * Runs the variants that can run, each from the flow file `fileOf` gives its plan, and answers
 * what each came to; device-only variants are skipped unless a physical device is attached.
 */
export const runFlows = async (
  deps: RunFlowsDeps,
  outcomes: readonly ScenarioOutcome[],
  fileOf: (plan: ExecutionPlan) => string,
): Promise<RunResult> => {
  const pick = pickRunnable(outcomes, await deps.probe.hasPhysicalDevice());
  deps.announce(pick);
  const verdicts =
    pick.run.length === 0
      ? new Map()
      : await deps.runner.run(pick.run.map(({ name, plan }) => ({ name, file: fileOf(plan) })));
  return {
    pick,
    rows: pick.run.map((variant) => ({ variant, status: runStatus(verdicts.get(variant.name)) })),
  };
};
