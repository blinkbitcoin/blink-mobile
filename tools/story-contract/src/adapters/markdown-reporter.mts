import { REPORT_FILES } from '../domain/flows.mts';
import type { Closeness } from '../domain/readiness.mts';
import type { StatusReport, Tally } from '../domain/report.mts';
import { toBytes } from '../domain/text.mts';
import type { OutputFile } from '../domain/tree.mts';
import type { Reporter } from '../ports/reporter.mts';

import { renderStatus } from './markdown-status.mts';
import { GENERATED, more, table } from './markdown-table.mts';

/** status.md (`markdown-status.mts`) and pending-steps.md (the work queue). */

const tallyRows = (tallies: readonly Tally[]): string[][] =>
  tallies.map((item, index) => [
    String(index + 1),
    String(item.count),
    item.text,
    item.stories.join(', '),
  ]);

export type MarkdownReporterOptions = {
  /** pending-steps.md lists only patterns seen at least this often; the rest are counted. */
  readonly minPatternCount?: number;
};

const unlisted = (count: number, min: number): string[] => {
  if (count === 0) return [];
  const what = min === 2 ? 'one-off patterns' : `patterns seen fewer than ${min} times`;
  return ['', `${count} ${what} not listed (see ${REPORT_FILES.json}).`];
};

/** How many rows each list of the "closest to ready" section shows. */
const UNLOCK_ROWS = 25;
const GROUP_ROWS = 10;

const examples = (scenarios: readonly string[]): string =>
  [...scenarios.slice(0, 3), ...(scenarios.length > 3 ? ['…'] : [])].join(', ');

const closenessSection = (close: Closeness): string[] => [
  '',
  `### ${close.steps} ${close.steps === 1 ? 'step' : 'steps'} away (${close.total})`,
  '',
  ...table(
    ['Scenarios', 'Missing', 'Examples'],
    close.groups
      .slice(0, GROUP_ROWS)
      .map((group) => [String(group.scenarios.length), group.missing, examples(group.scenarios)]),
  ),
  ...more(close.groups.length - GROUP_ROWS, 'groups'),
];

const renderClosest = (report: StatusReport): string[] => [
  '## Closest to ready',
  '',
  'Pending scenario variants (a scenario in one namespace) by how many steps hold them back,',
  'and the patterns that would complete the most of them: a variant missing n pieces',
  '(patterns, texts, screens) counts 1/n for each. Grow the library from the top of this',
  'list; `propose` does (`--order unlock`).',
  '',
  ...table(
    ['Steps missing', 'Variants'],
    report.closest.map((close) => [String(close.steps), String(close.total)]),
  ),
  '',
  '### Patterns by the variants they would complete',
  '',
  ...table(
    ['#', 'Completes', 'Alone', 'Steps', 'Pattern', 'Example stories'],
    report.unlocks
      .slice(0, UNLOCK_ROWS)
      .map((item, index) => [
        String(index + 1),
        item.weighted.toFixed(1),
        String(item.alone),
        String(item.count),
        item.text,
        item.stories.join(', '),
      ]),
  ),
  ...report.closest.flatMap(closenessSection),
  '',
];

const renderPending = (report: StatusReport, min: number): string => {
  const listed = report.patterns.filter((item) => item.count >= min);
  return [
    '# Pending steps',
    '',
    GENERATED,
    '',
    ...renderClosest(report),
    '## By frequency',
    '',
    'Steps no definition matches, grouped by pattern (quoted text as "X"), most frequent first:',
    'the order to grow the step library in.',
    '',
    ...table(['#', 'Steps', 'Pattern', 'Example stories'], tallyRows(listed)),
    ...unlisted(report.patterns.length - listed.length, min),
    '',
    '## Text not in the app',
    '',
    'Quoted text a definition would look for on screen that the app has no string for.',
    '',
    ...table(['#', 'Steps', 'Text', 'Example stories'], tallyRows(report.unknownTexts)),
    '',
    '## Screens the app map cannot reach',
    '',
    'Screens a navigation step names that the app map does not have, has no path to, or has',
    'more than one of: grow the map (or its overrides) rather than the step library.',
    '',
    ...table(['#', 'Steps', 'Screen', 'Example stories'], tallyRows(report.unknownScreens)),
    '',
  ].join('\n');
};

export const markdownReporter = ({
  minPatternCount = 1,
}: MarkdownReporterOptions = {}): Reporter => ({
  render: (report): OutputFile[] => [
    { path: REPORT_FILES.status, bytes: toBytes(renderStatus(report)) },
    { path: REPORT_FILES.pending, bytes: toBytes(renderPending(report, minPatternCount)) },
  ],
});
