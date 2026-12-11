import type { CompileResult } from '../app/compile-flows.mts';
import type { ReportResult } from '../app/report-status.mts';
import type { RuntimeResult } from '../app/run-runtime.mts';
import { buildReport, type ScenarioOutcome, type StatusReport } from '../domain/report.mts';
import type { TreeDiff } from '../domain/tree.mts';
import type { Logger } from '../ports/logger.mts';

/** One line of counts, the same for every command: what compiles, and what holds the rest. */
export const summaryLine = ({ total }: StatusReport): string =>
  `${total.total} scenarios: ${total.counts.ready} ready, ${total.counts['device-only']} device-only, ${total.counts.blocked} blocked, ${total.counts.pending} pending`;

const changes = (diff: TreeDiff): string =>
  `${diff.changed.length} files written, ${diff.removed.length} removed`;

export const reportCompile = (result: CompileResult, directory: string, logger: Logger): void => {
  logger.info(summaryLine(result.report));
  logger.info(
    result.kind === 'checked'
      ? `${directory} is up to date`
      : `${directory}: ${changes(result.diff)}`,
  );
};

export const reportStatusFiles = (
  result: ReportResult,
  where: { readonly directory: string; readonly check: boolean },
  logger: Logger,
): void => {
  logger.info(summaryLine(result.report));
  logger.info(
    where.check
      ? `${where.directory} is up to date`
      : `${where.directory}: ${changes(result.diff)}`,
  );
};

export const reportRuntime = (
  result: RuntimeResult,
  outcomes: readonly ScenarioOutcome[],
  logger: Logger,
): void => {
  logger.info(summaryLine(buildReport(outcomes)));
  logger.info(
    `dry run: ${result.plans.length} plans emitted as ${result.files} files in ${result.directory}; nothing was executed, and the directory is left for inspection`,
  );
};
