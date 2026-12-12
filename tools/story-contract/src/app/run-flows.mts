import type { ExecutionPlan } from '../domain/ir.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import {
  type FlowVerdict,
  pickRunnable,
  type RunPick,
  type RunVariant,
  runStatus,
} from '../domain/run.mts';
import type { Status } from '../domain/status.mts';
import type { DevicePreparer } from '../ports/device-preparer.mts';
import type { DeviceProbe } from '../ports/device-probe.mts';
import type { FlowFile, FlowRunner } from '../ports/flow-runner.mts';

export type RunFlowsDeps = {
  readonly runner: FlowRunner;
  readonly probe: DeviceProbe;
  /** Readies the device for the run (animations off) and puts it back after. */
  readonly preparer: DevicePreparer;
  /** Told what runs and what is skipped, before the run starts. */
  readonly announce: (pick: RunPick) => void;
};

export type RunRow = {
  readonly variant: RunVariant;
  readonly status: Status;
  /** Whether the device or the runner failed it first, so it ran a second time. */
  readonly retried: boolean;
  /** Where what the failed flow left (screenshots, logs) was kept, or null. */
  readonly artifacts: string | null;
  /** What the flow matched but warns about, such as text only in another case. */
  readonly warnings: readonly string[];
};

export type RunResult = {
  readonly pick: RunPick;
  /** One per variant that ran: green or red. */
  readonly rows: readonly RunRow[];
};

/** A verdict worth a second run: none at all, or a failure of the device, not the flow. */
const needsRetry = (verdict: FlowVerdict | undefined): boolean =>
  verdict === undefined || (!verdict.passed && verdict.infrastructure);

/**
 * Runs the flows, then once more each one the device or runner failed: a failed assertion is
 * never run again, so a retry cannot hide a flow that fails on its own.
 */
const runWithRetry = async (runner: FlowRunner, flows: readonly FlowFile[]) => {
  const first = await runner.run(flows);
  const again = flows.filter((flow) => needsRetry(first.get(flow.name)));
  const second = again.length === 0 ? new Map<string, FlowVerdict>() : await runner.run(again);
  const retried = new Set(again.map((flow) => flow.name));
  const verdict = (name: string) => (retried.has(name) ? second.get(name) : first.get(name));
  return { verdict, retried };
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
  if (pick.run.length === 0) return { pick, rows: [] };
  const restore = await deps.preparer.prepare();
  try {
    const flows = pick.run.map(({ name, plan }) => ({ name, file: fileOf(plan) }));
    const { verdict, retried } = await runWithRetry(deps.runner, flows);
    return {
      pick,
      rows: pick.run.map((variant) => ({
        variant,
        status: runStatus(verdict(variant.name)),
        retried: retried.has(variant.name),
        artifacts: verdict(variant.name)?.artifacts ?? null,
        warnings: verdict(variant.name)?.warnings ?? [],
      })),
    };
  } finally {
    await restore();
  }
};
