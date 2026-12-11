import { isImportOwned } from '../domain/layout.mts';
import type { TreeDiff } from '../domain/tree.mts';
import type { FileSystem } from '../ports/file-system.mts';

/** The files under the directory an operation owns (by default, the import's), with their bytes. */
export const readOwned = async (
  fs: FileSystem,
  directory: string,
  owns: (path: string) => boolean = isImportOwned,
): Promise<Map<string, Uint8Array>> => {
  const paths = (await fs.list(directory)).filter(owns);
  const files = await Promise.all(
    paths.map(
      async (path) => [path, (await fs.read(`${directory}/${path}`)) ?? new Uint8Array()] as const,
    ),
  );
  return new Map(files);
};

export const applyDiff = async (
  fs: FileSystem,
  directory: string,
  diff: TreeDiff,
): Promise<void> => {
  await Promise.all(diff.changed.map((file) => fs.write(`${directory}/${file.path}`, file.bytes)));
  await Promise.all(diff.removed.map((path) => fs.remove(`${directory}/${path}`)));
};
