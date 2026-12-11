import { fail } from '../domain/errors.mts';
import { listLines } from '../domain/text.mts';
import { diffTree, isEmptyDiff, type OutputFile, type TreeDiff } from '../domain/tree.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { applyDiff, readOwned } from './owned-tree.mts';

export type SyncOptions = {
  /** Absolute path of the directory the files belong in. */
  readonly directory: string;
  /** The files there this operation writes and may delete; nothing else is touched. */
  readonly owns: (path: string) => boolean;
  /** Fail on any difference instead of writing. */
  readonly check: boolean;
  /** What re-creates the files, for the drift message (`story-contract compile`). */
  readonly remedy: string;
};

const describeDrift = (diff: TreeDiff): string =>
  listLines([
    ...diff.changed.map((file) => `differs or missing: ${file.path}`),
    ...diff.removed.map((path) => `stale: ${path}`),
  ]);

/**
 * Makes the owned files of a directory exactly the planned ones: writes what differs and
 * deletes what is no longer planned, or under `check` fails listing the differences.
 */
export const syncTree = async (
  fs: FileSystem,
  planned: readonly OutputFile[],
  options: SyncOptions,
): Promise<TreeDiff> => {
  const owned = await readOwned(fs, options.directory, options.owns);
  const diff = diffTree(planned, owned);
  if (options.check && !isEmptyDiff(diff))
    fail(
      'drift',
      `${options.directory} is out of date; run ${options.remedy}:\n${describeDrift(diff)}`,
    );
  if (!options.check) await applyDiff(fs, options.directory, diff);
  return diff;
};
