import { fail } from '../domain/errors.mts';
import { baseName, directoryOf } from '../domain/paths.mts';
import { relocateImports } from '../domain/proposal-module.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { proposedDir, testFileOf } from './write-proposals.mts';

/*
 * `accept`: a reviewed proposal moves into the live library, as it is. A step module moves
 * with its test from `<steps>/proposed/` to `<steps>/` (their relative imports rewritten to
 * name the same files from there); an override moves from `<overrides>/proposed/` to
 * `<overrides>/`. Nothing is overwritten. The caller compiles afterwards.
 */

export type AcceptDirs = { readonly steps: string; readonly overrides: string };

type Move = { readonly from: string; readonly to: string; readonly relocate: boolean };

const isTest = (file: string): boolean => file.endsWith('.test.mts');

const movesFor = (dirs: AcceptDirs, file: string): Move[] => {
  const here = directoryOf(file);
  const name = baseName(file);
  if (here === proposedDir(dirs.steps) && name.endsWith('.mts') && !isTest(name))
    return [file, testFileOf(file)].map((from) => ({
      from,
      to: `${dirs.steps}/${baseName(from)}`,
      relocate: true,
    }));
  if (here === proposedDir(dirs.overrides) && name.endsWith('.yaml'))
    return [{ from: file, to: `${dirs.overrides}/${name}`, relocate: false }];
  return fail(
    'usage',
    `${file} is not a proposal: accept takes a step module in ${proposedDir(dirs.steps)} or an override in ${proposedDir(dirs.overrides)}`,
  );
};

const read = async (fs: FileSystem, move: Move): Promise<Uint8Array> => {
  if ((await fs.read(move.to)) !== null) fail('usage', `${move.to} exists already; nothing moved`);
  return (await fs.read(move.from)) ?? fail('usage', `${move.from} does not exist; nothing moved`);
};

const contentAt = (move: Move, bytes: Uint8Array, moved: ReadonlyMap<string, string>) =>
  move.relocate
    ? toBytes(
        relocateImports(toText(bytes), {
          from: directoryOf(move.from),
          to: directoryOf(move.to),
          moved,
        }),
      )
    : bytes;

/** Moves the proposal (and a step module's test); answers where they went. */
export const acceptProposal = async (
  fs: FileSystem,
  dirs: AcceptDirs,
  file: string,
): Promise<string[]> => {
  const moves = movesFor(dirs, file);
  const contents = await Promise.all(moves.map((move) => read(fs, move)));
  const moved = new Map(moves.map((move) => [move.from, move.to]));
  for (const [index, move] of moves.entries()) {
    await fs.write(move.to, contentAt(move, contents[index] as Uint8Array, moved));
    await fs.remove(move.from);
  }
  return moves.map((move) => move.to);
};
