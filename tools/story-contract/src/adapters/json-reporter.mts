import { REPORT_FILES } from '../domain/flows.mts';
import { renderJson } from '../domain/manifest.mts';
import type { StatusReport } from '../domain/report.mts';
import { toBytes } from '../domain/text.mts';
import type { Reporter } from '../ports/reporter.mts';

/** status.json: the counts and one row per scenario, for tools. */
export const jsonReporter = (): Reporter => ({
  render: (report: StatusReport) => [
    {
      path: REPORT_FILES.json,
      bytes: toBytes(
        renderJson({
          formatVersion: 1,
          total: report.total,
          areas: report.areas,
          namespaces: report.namespaces,
          classification: report.classification,
          scenarios: report.rows,
        }),
      ),
    },
  ],
});
