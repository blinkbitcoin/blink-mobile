import { istanbulCoverageReporter } from '../adapters/istanbul-coverage-reporter.mts';
import { markdownCoverageGaps } from '../adapters/markdown-coverage-gaps.mts';
import { coverageStore } from '../app/coverage-store.mts';
import { GAPS_FILE, reportCoverage, STORIES_FILE } from '../app/report-coverage.mts';
import { percent } from '../domain/coverage-merge.mts';
import { fail } from '../domain/errors.mts';
import { latestResults } from '../domain/run-history.mts';
import { configOf } from './config.mts';
import type { Command } from './run.mts';
import { HISTORY_FILE, readHistory } from './run-history-file.mts';

/** Merges what a coverage run collected into reports, and writes the gap report. */
export const coverageCommand: Command = async (args, runtime) => {
  const { contract } = await configOf(args, runtime);
  const coverage = contract?.coverage;
  if (contract === null || coverage === null || coverage === undefined)
    return fail('config', 'coverage needs contract.coverage: what coverage counts');
  const report = await reportCoverage(
    {
      fs: runtime.fs,
      store: coverageStore(runtime.fs, coverage.raw),
      reporter: istanbulCoverageReporter(),
      renderGaps: markdownCoverageGaps,
      logger: runtime.logger,
    },
    {
      coverage,
      reports: contract.reports,
      results: latestResults(await readHistory(runtime, `${contract.reports}/${HISTORY_FILE}`)),
    },
  );
  for (const file of report.superseded)
    runtime.logger.warn(`coverage: ${file} changed during the run; the busiest version counts`);
  const { loaded, gaps } = report;
  runtime.logger.info(
    [
      `coverage: the steps of ${report.stories} stories ran ${loaded.files} of ${report.scope} files,`,
      `${percent(loaded.statements)}% of their statements;`,
      `${gaps.neverLoaded.length} files and ${gaps.uncalled.length} functions no story reaches;`,
      `the ${report.green.stories} green in their latest run reach ${report.green.files} files.`,
    ].join(' '),
  );
  runtime.logger.info(
    `coverage: reports in ${coverage.out} (${STORIES_FILE} by story), gaps in ${contract.reports}/${GAPS_FILE}`,
  );
};
