import type { ImportDone as Done, ImportResult } from '../app/import-stories.mts';
import type { VerifyResult } from '../app/verify-stories.mts';
import type { ShotPlan } from '../domain/shots.mts';
import type { ImportSummary } from '../domain/stories.mts';
import type { Logger } from '../ports/logger.mts';

const megabytes = (bytes: number): string => `${(bytes / 1_000_000).toFixed(2)} MB`;

const counts = (summary: ImportSummary): string[] => [
  `${summary.stories} stories, ${summary.scenarios} scenarios (${summary.multiScenario} stories with more than one), ${Object.keys(summary.areas).length} areas`,
  `  ${Object.entries(summary.areas)
    .map(([area, count]) => `${area} ${count}`)
    .join(', ')}`,
];

const SHOT_MODES: Readonly<Record<ShotPlan['mode'], string>> = {
  copy: 'copied in',
  link: 'over the limit, so linked to upstream instead of copied',
};

const shots = (plan: ShotPlan): string =>
  `shots: ${plan.count} files, ${megabytes(plan.bytes)}, ${SHOT_MODES[plan.mode]} (limit ${megabytes(plan.limitBytes)})`;

const commit = (result: Done): string => `${result.source}@${result.sha} (${result.ref})`;

const written = (result: Done, logger: Logger): void => {
  logger.info(`imported ${commit(result)}: ${counts(result.summary).join('\n')}`);
  logger.info(shots(result.shots));
  logger.info(`${result.diff.changed.length} files written, ${result.diff.removed.length} removed`);
};

const checked = (result: Done, logger: Logger): void => {
  logger.info(`up to date with ${commit(result)}: ${counts(result.summary).join('\n')}`);
  if (result.newer !== null)
    logger.info(`${result.ref} has moved on to ${result.newer}; run the import to take it`);
};

const DONE: Readonly<Record<Done['kind'], (result: Done, logger: Logger) => void>> = {
  written,
  checked,
};

export const reportImport = (result: ImportResult, logger: Logger): void => {
  if (result.kind === 'skipped') logger.warn(`import skipped: ${result.reason}`);
  else DONE[result.kind](result, logger);
};

export const reportVerify = (result: VerifyResult, outputDir: string, logger: Logger): void =>
  logger.info(
    `${outputDir} is consistent: ${result.stories} stories, ${result.scenarios} scenarios, ${result.files} files`,
  );
