import { fail } from '../domain/errors.mts';
import type { ExecutionPlan } from '../domain/ir.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import type { Emitter } from '../ports/emitter.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { plansOf } from './resolve-plans.mts';

export type RuntimeDeps = { readonly fs: FileSystem; readonly emitter: Emitter };

export type RuntimeResult = {
  /** The scratch directory the flows were emitted into; nothing is committed. */
  readonly directory: string;
  readonly plans: readonly ExecutionPlan[];
  readonly files: number;
};

/** Fails unless the run is a dry run: executing flows comes with the runner (phase 4). */
export const assertDryRun = (dryRun: boolean): void => {
  if (!dryRun)
    fail(
      'unsupported',
      'run --runtime only resolves and emits for now (--dry-run); executing the flows comes with the runner',
    );
};

/**
 * Runtime mode: the same plans as compile-time mode, emitted into a scratch directory to run
 * at once. A dry run stops there and leaves the directory for inspection.
 */
export const runRuntime = async (
  deps: RuntimeDeps,
  outcomes: readonly ScenarioOutcome[],
): Promise<RuntimeResult> => {
  const directory = await deps.fs.makeTempDir('story-contract-run-');
  const plans = plansOf(outcomes);
  const files = deps.emitter.emit(plans);
  await Promise.all(files.map((file) => deps.fs.write(`${directory}/${file.path}`, file.bytes)));
  return { directory, plans, files: files.length };
};
