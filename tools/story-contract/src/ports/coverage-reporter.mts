import type { FileCoverage } from '../domain/coverage.mts';
import type { CoverageReport } from '../domain/coverage-gaps.mts';

/** Writes merged coverage as the usual reports (html, lcov, json-summary) into a directory. */
export interface CoverageReporter {
  write(files: readonly FileCoverage[], directory: string): Promise<void>;
}

/** Renders what `coverage` found as the gap report's text. */
export type GapRenderer = (report: CoverageReport) => string;
