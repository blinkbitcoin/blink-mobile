import { fail } from '../domain/errors.mts';
import { type FlowScope, inScope } from '../domain/flows.mts';
import { buildReport, type ScenarioOutcome, type StatusReport } from '../domain/report.mts';
import { listLines } from '../domain/text.mts';
import type { TreeDiff } from '../domain/tree.mts';
import type { Emitter } from '../ports/emitter.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { plansOf } from './resolve-plans.mts';
import { syncTree } from './sync-tree.mts';

export type CompileDeps = { readonly fs: FileSystem; readonly emitter: Emitter };

export type CompileOptions = {
  /** Absolute path of the flows directory; the compiler owns what its emitter writes there. */
  readonly directory: string;
  /** The part of it this compile owns: all of it, an area, or one story. */
  readonly scope: FlowScope;
  /** Fail when the flows on disk differ from what compiling gives; write nothing. */
  readonly check: boolean;
  /** Fail when any scenario is pending. */
  readonly strict: boolean;
};

export type CompileResult = {
  readonly kind: 'written' | 'checked';
  readonly diff: TreeDiff;
  readonly report: StatusReport;
};

const assertNothingPending = (outcomes: readonly ScenarioOutcome[]): void => {
  const pending = outcomes.filter((outcome) => outcome.plan === null);
  if (pending.length > 0)
    fail(
      'pending',
      `${pending.length} scenarios are pending (--strict):\n${listLines(
        pending.map(
          (outcome) => `${outcome.storyId} "${outcome.scenario}": ${outcome.status.reason}`,
        ),
      )}`,
    );
};

/**
 * Compile-time mode: the plans as flow files, committed and reviewed. Writes what changed and
 * deletes flows no scenario compiles to any more, only inside the flows directory and scope.
 */
export const compileFlows = async (
  deps: CompileDeps,
  outcomes: readonly ScenarioOutcome[],
  options: CompileOptions,
): Promise<CompileResult> => {
  if (options.strict) assertNothingPending(outcomes);
  const diff = await syncTree(deps.fs, deps.emitter.emit(plansOf(outcomes)), {
    directory: options.directory,
    owns: (path) => deps.emitter.owns(path) && inScope(options.scope, path),
    check: options.check,
    remedy: 'story-contract compile',
  });
  return { kind: options.check ? 'checked' : 'written', diff, report: buildReport(outcomes) };
};
