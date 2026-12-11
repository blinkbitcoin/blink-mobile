import type { Override } from '../domain/override.mts';
import { baseName, relativeSpecifier } from '../domain/paths.mts';
import { assembleTest } from '../domain/proposal-module.mts';
import { toBytes } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { CheckedStep, Rejected } from './check-steps.mts';

/*
 * Where proposals go for review, never into the live library: `<steps>/proposed/<batch>.mts`
 * with its test, `<overrides>/proposed/<scenario>.yaml`, and what failed a check, with why,
 * in `proposed/rejected/<batch>.md` beside each.
 */

export const PROPOSED = 'proposed';
export const REJECTED = 'rejected';

export type ProposalDirs = {
  readonly steps: string;
  readonly overrides: string;
  /** Absolute paths the generated test imports: the testing helpers, the app's strings and map. */
  readonly testing: string;
  readonly strings: string | null;
  readonly appMap: string | null;
};

export const proposedDir = (directory: string): string => `${directory}/${PROPOSED}`;

export const rejectedFile = (directory: string, batch: string): string =>
  `${proposedDir(directory)}/${REJECTED}/${batch}.md`;

export const moduleFile = (dirs: ProposalDirs, batch: string): string =>
  `${proposedDir(dirs.steps)}/${batch}.mts`;

/** The test file beside a step module: `x.mts` → `x.test.mts`. */
export const testFileOf = (module: string): string => module.replace(/\.mts$/, '.test.mts');

const write = (fs: FileSystem, file: string, text: string) => fs.write(file, toBytes(text));

export const writeStepModule = async (
  fs: FileSystem,
  dirs: ProposalDirs,
  module: { readonly batch: string; readonly text: string; readonly steps: readonly CheckedStep[] },
) => {
  const file = moduleFile(dirs, module.batch);
  const here = proposedDir(dirs.steps);
  const test = assembleTest({
    batch: module.batch,
    testing: relativeSpecifier(here, dirs.testing),
    strings: dirs.strings === null ? null : relativeSpecifier(here, dirs.strings),
    appMap: dirs.appMap === null ? null : relativeSpecifier(here, dirs.appMap),
    module: `./${baseName(file)}`,
    cases: module.steps.flatMap((step) => step.cases),
  });
  await write(fs, file, module.text);
  await write(fs, testFileOf(file), test);
  return [file, testFileOf(file)];
};

export const writeOverrides = async (
  fs: FileSystem,
  directory: string,
  overrides: { readonly valid: readonly Override[]; readonly render: (o: Override) => string },
) => {
  const files = overrides.valid.map((override) => `${proposedDir(directory)}/${override.file}`);
  await Promise.all(
    overrides.valid.map((override, index) =>
      write(fs, files[index] as string, overrides.render(override)),
    ),
  );
  return files;
};

const rejectedEntry = ({ proposal, reason }: Rejected): string =>
  `- **${reason}**\n\n  \`\`\`\n${proposal
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')}\n  \`\`\``;

/** The rejected proposals of a batch with their reasons, or nothing when there are none. */
export const writeRejected = async (
  fs: FileSystem,
  file: string,
  report: { readonly batch: string; readonly rejected: readonly Rejected[] },
) => {
  if (report.rejected.length === 0) return [];
  const text = [
    `# Rejected proposals of ${report.batch}`,
    '',
    'Proposals that failed a check, with the reason. Kept for a person to read; nothing loads them.',
    '',
    ...report.rejected.map(rejectedEntry),
    '',
  ].join('\n');
  await write(fs, file, text);
  return [file];
};
