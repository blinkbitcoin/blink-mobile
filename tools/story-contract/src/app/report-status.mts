import { buildReport, type ScenarioOutcome, type StatusReport } from '../domain/report.mts';
import type { Orphan } from '../domain/review.mts';
import type { TreeDiff } from '../domain/tree.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { Reporter } from '../ports/reporter.mts';
import { syncTree } from './sync-tree.mts';

export type ReportDeps = { readonly fs: FileSystem; readonly reporters: readonly Reporter[] };

export type ReportOptions = {
  /** Absolute path of the reports directory; only the reporters' own files are touched. */
  readonly directory: string;
  /** Fail when the reports on disk differ; write nothing. */
  readonly check: boolean;
  /** Reviewed entries for no scenario, listed in the reports. */
  readonly orphans: readonly Orphan[];
};

export type ReportResult = { readonly report: StatusReport; readonly diff: TreeDiff };

/** One report model, rendered by every reporter (status.json, status.md, pending-steps.md). */
export const reportStatus = async (
  deps: ReportDeps,
  outcomes: readonly ScenarioOutcome[],
  options: ReportOptions,
): Promise<ReportResult> => {
  const report = buildReport(outcomes, options.orphans);
  const files = deps.reporters.flatMap((reporter) => reporter.render(report));
  const names = new Set(files.map((file) => file.path));
  const diff = await syncTree(deps.fs, files, {
    directory: options.directory,
    owns: (path) => names.has(path),
    check: options.check,
    remedy: 'story-contract report',
  });
  return { report, diff };
};
