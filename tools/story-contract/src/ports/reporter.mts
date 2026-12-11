import type { StatusReport } from '../domain/report.mts';
import type { OutputFile } from '../domain/tree.mts';

/** Renders the status report into files, paths relative to the reports directory. */
export interface Reporter {
  render(report: StatusReport): OutputFile[];
}
