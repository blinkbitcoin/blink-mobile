import type { CompileResult } from '../app/compile-flows.mts';
import type { ReportResult } from '../app/report-status.mts';
import type { RuntimeResult } from '../app/run-runtime.mts';
import {
  type AreaCounts,
  buildReport,
  COMPILE_STATUSES,
  type ScenarioOutcome,
  type StatusReport,
} from '../domain/report.mts';
import type { TreeDiff } from '../domain/tree.mts';
import type { Logger } from '../ports/logger.mts';

const counts = ({ counts: of }: AreaCounts): string =>
  COMPILE_STATUSES.map((status) => `${of[status]} ${status}`).join(', ');

/**
 * One line of counts, the same for every command: the scenarios (each at its worst variant),
 * then the variants (a scenario in one namespace) when some scenario has more than one.
 */
export const summaryLine = ({ total, variants }: StatusReport): string => {
  const scenarios = `${total.total} scenarios: ${counts(total)}`;
  return variants.total === total.total
    ? scenarios
    : `${scenarios}; ${variants.total} variants: ${counts(variants)}`;
};

const changes = (diff: TreeDiff): string =>
  `${diff.changed.length} files written, ${diff.removed.length} removed`;

/** What needs a person's review: never a failure, always said. */
const warnReview = ({ review }: StatusReport, logger: Logger): void => {
  if (review.stale.length > 0)
    logger.warn(
      `${review.stale.length} scenarios need review: a reviewed entry for each went stale (see status.md)`,
    );
  for (const orphan of review.orphans) logger.warn(orphan);
};

export const reportCompile = (result: CompileResult, directory: string, logger: Logger): void => {
  logger.info(summaryLine(result.report));
  warnReview(result.report, logger);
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
  warnReview(result.report, logger);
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
