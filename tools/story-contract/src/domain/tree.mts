import { sameBytes } from './text.mts';

/** A file an operation wants on disk, its path relative to the output directory. */
export type OutputFile = { readonly path: string; readonly bytes: Uint8Array };

/** What it takes to turn the directory into the planned tree. */
export type TreeDiff = {
  readonly changed: readonly OutputFile[];
  readonly removed: readonly string[];
};

/**
 * Compares the planned files with the owned files already on disk: a planned file that is
 * missing or different is changed, an owned file the plan no longer has is removed.
 */
export const diffTree = (
  planned: readonly OutputFile[],
  existing: ReadonlyMap<string, Uint8Array>,
): TreeDiff => {
  const plannedPaths = new Set(planned.map((file) => file.path));
  const differs = (file: OutputFile): boolean => {
    const current = existing.get(file.path);
    return current === undefined || !sameBytes(current, file.bytes);
  };
  return {
    changed: planned.filter(differs),
    removed: [...existing.keys()].filter((path) => !plannedPaths.has(path)).toSorted(),
  };
};

export const isEmptyDiff = (diff: TreeDiff): boolean =>
  diff.changed.length === 0 && diff.removed.length === 0;
