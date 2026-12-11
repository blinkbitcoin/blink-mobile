import { REPORT_FILES } from '../domain/flows.mts';
import { COMPILE_STATUSES, type ReportRow, type StatusReport } from '../domain/report.mts';
import { countRow, GENERATED, more, table } from './markdown-table.mts';

/** status.md: scenarios and their variants by area and namespace, and what holds them. */

const LEGEND = [
  '- **ready**: compiled, and nothing holds it back.',
  '- **device-only**: compiled; it runs only on a physical device.',
  '- **blocked**: compiled; it needs a backend, credentials or a platform the run lacks.',
  '- **pending**: a step matches no definition, quotes text the app does not have, or names a',
  '  screen the app map cannot reach; see',
  `  [${REPORT_FILES.pending}](${REPORT_FILES.pending}).`,
  '- **needs-review**: a reviewed entry for it (its namespaces, or its override) was reviewed',
  '  against an older version of the scenario; no flow until it is reviewed again.',
  '- **invalid**: the story breaks a rule the config sets for stories (a Background it',
  '  requires); no flow until the story is fixed upstream.',
];

const VARIANTS = [
  'A scenario runs once in each namespace it is classified into: one variant each, with its',
  'own flow and status. A scenario counts at its worst variant: ready only when every',
  'variant is ready.',
];

/** A row's cells, with its namespace when the consumer has namespaces. */
const statusCells = (row: ReportRow, namespaced: boolean): string[] => [
  `\`${row.flow}\``,
  ...(namespaced ? [String(row.kind)] : []),
  row.scenario,
  row.reasons.join('; '),
  row.by ?? '',
];

const statusSection = (report: StatusReport, status: string): string[] => {
  const matching = report.rows.filter((row) => row.status === status);
  if (matching.length === 0) return [];
  const namespaced = report.namespaces.length > 0;
  return [
    '',
    `## ${status} (${matching.length})`,
    '',
    ...table(
      ['Flow', ...(namespaced ? ['Namespace'] : []), 'Scenario', 'Reason', 'Resolved by'],
      matching.map((row) => statusCells(row, namespaced)),
    ),
  ];
};

/** How many scenarios each list of status.md names; status.json has every one. */
const LISTED = 20;
const DIFFERING = 50;

const unclassifiedLines = ({ unclassified }: StatusReport['classification']): string[] => {
  if (unclassified.length === 0) return [];
  const listed = unclassified.slice(0, LISTED).map((flow) => `- \`${flow}\``);
  return [
    '',
    `Unclassified (${unclassified.length}): no rule matches them and the overlay has none of them.`,
    '',
    ...listed,
    ...more(unclassified.length - LISTED, 'scenarios'),
  ];
};

/** Each area's variants by namespace: ready of all, one column per namespace. */
const areaNamespaceTable = (report: StatusReport): string[] => {
  const names = report.namespaces.map((counts) => counts.area);
  return table(
    ['Area', ...names.map((name) => `${name} (ready/variants)`)],
    report.areaNamespaces.map(({ area, namespaces }) => [
      area,
      ...names.map((name) => {
        const counts = namespaces.find((item) => item.area === name);
        return counts === undefined ? '' : `${counts.counts.ready}/${counts.total}`;
      }),
    ]),
  );
};

const namespaceSection = (report: StatusReport): string[] => {
  if (report.namespaces.length === 0) return [];
  return [
    '',
    '## By namespace',
    '',
    ...VARIANTS,
    '',
    ...table(['Namespace', 'Variants', ...COMPILE_STATUSES], report.namespaces.map(countRow)),
    '',
    ...areaNamespaceTable(report),
    '',
    ...table(
      ['Classified by', 'Scenarios'],
      report.classification.by.map((item) => [item.by, String(item.count)]),
    ),
    ...unclassifiedLines(report.classification),
  ];
};

const sameBehaviourSection = ({ sameBehaviour }: StatusReport): string[] => {
  if (sameBehaviour.scenarios === 0) return [];
  const { namespaces, differ } = sameBehaviour;
  return [
    '',
    '## Same behaviour, several namespaces',
    '',
    `${sameBehaviour.scenarios} scenarios are the same behaviour verified in more than one namespace; the variants of ${differ.length} of them differ in status:`,
    '',
    ...table(
      ['Flow', ...namespaces],
      differ
        .slice(0, DIFFERING)
        .map((item) => [
          `\`${item.flow}\``,
          ...namespaces.map((name) => item.statuses[name] ?? ''),
        ]),
    ),
    ...more(differ.length - DIFFERING, 'scenarios'),
  ];
};

const reviewSection = ({ review }: StatusReport): string[] => {
  if (review.stale.length === 0 && review.orphans.length === 0) return [];
  return [
    '',
    `## Needs review (${review.stale.length})`,
    '',
    'Reviewed entries whose scenario changed upstream: review each again and update its hash.',
    '',
    ...table(
      ['Flow', 'Namespaces', 'Why'],
      review.stale.map((item) => [`\`${item.flow}\``, item.namespaces.join(', '), item.reason]),
    ),
    ...(review.orphans.length === 0
      ? []
      : ['', 'Reviewed entries for no scenario:', '', ...review.orphans.map((why) => `- ${why}`)]),
  ];
};

const variantsLine = ({ variants, namespaces }: StatusReport): string[] =>
  namespaces.length === 0
    ? []
    : [
        '',
        `Variants: ${variants.total} (${COMPILE_STATUSES.map((status) => `${variants.counts[status]} ${status}`).join(', ')}).`,
      ];

export const renderStatus = (report: StatusReport): string =>
  [
    '# User story status',
    '',
    GENERATED,
    '',
    ...table(
      ['Area', 'Scenarios', ...COMPILE_STATUSES],
      [...report.areas, report.total].map(countRow),
    ),
    ...variantsLine(report),
    ...namespaceSection(report),
    ...sameBehaviourSection(report),
    ...reviewSection(report),
    '',
    ...LEGEND,
    ...['invalid', 'needs-review', 'device-only', 'blocked', 'ready'].flatMap((status) =>
      statusSection(report, status),
    ),
    '',
  ].join('\n');
