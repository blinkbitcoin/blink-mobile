import { fail } from '../domain/errors.mts';
import { renderJson } from '../domain/manifest.mts';
import { baseName, directoryOf } from '../domain/paths.mts';
import { relocateImports } from '../domain/proposal-module.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { proposedDir, testFileOf } from './write-proposals.mts';

/*
 * `accept`: a reviewed proposal moves into the live library, as it is. A step module moves
 * with its test from `<steps>/proposed/` to `<steps>/` (their relative imports rewritten to
 * name the same files from there); an override moves from `<overrides>/proposed/` to
 * `<overrides>/`; a proposed overlay file's entries join the namespace overlay, in key
 * order, replacing only stale entries. Nothing else is overwritten. The caller compiles
 * afterwards, which checks every entry.
 */

export type AcceptDirs = {
  readonly steps: string;
  readonly overrides: string;
  /** The namespace overlay file, or null for a consumer without namespaces. */
  readonly namespaces: string | null;
};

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

type Entries = Readonly<Record<string, unknown>>;

const scenariosIn = (file: string, bytes: Uint8Array | null): Entries => {
  if (bytes === null) return {};
  try {
    return (JSON.parse(toText(bytes)) as { scenarios?: Entries }).scenarios ?? {};
  } catch (error) {
    return fail('usage', `${file}: ${(error as Error).message}; nothing accepted`);
  }
};

const hashOf = (entry: unknown): unknown => (entry as { hash?: unknown } | null)?.hash;

/**
 * Merges a proposed overlay file into the overlay. An entry replaces one reviewed against
 * another version of the scenario (a stale one); one the overlay has for the same version
 * fails, changing nothing.
 */
const acceptClassification = async (fs: FileSystem, overlay: string, file: string) => {
  const proposed = scenariosIn(file, await fs.read(file));
  const live = await fs.read(overlay);
  const existing = scenariosIn(overlay, live);
  const twice = Object.keys(proposed).filter(
    (key) => key in existing && hashOf(existing[key]) === hashOf(proposed[key]),
  );
  if (twice.length > 0)
    fail('usage', `${overlay} has ${twice.join(', ')} already; nothing accepted`);
  const comment = live === null ? OVERLAY_COMMENT : (JSON.parse(toText(live)) as Entries).$comment;
  const scenarios = Object.fromEntries(
    Object.entries({ ...existing, ...proposed }).toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );
  await fs.write(overlay, toBytes(renderJson({ $comment: comment, scenarios })));
  await fs.remove(file);
  return [overlay];
};

const OVERLAY_COMMENT =
  'Reviewed namespaces for scenarios the rules do not classify, each pinned to the scenario hash.';

const isClassification = (
  dirs: AcceptDirs,
  file: string,
): dirs is AcceptDirs & { namespaces: string } =>
  dirs.namespaces !== null &&
  directoryOf(file) === proposedDir(directoryOf(dirs.namespaces)) &&
  file.endsWith('.json');

/** Moves the proposal (and a step module's test), or merges an overlay file; answers where. */
export const acceptProposal = async (
  fs: FileSystem,
  dirs: AcceptDirs,
  file: string,
): Promise<string[]> => {
  if (isClassification(dirs, file)) return acceptClassification(fs, dirs.namespaces, file);
  const moves = movesFor(dirs, file);
  const contents = await Promise.all(moves.map((move) => read(fs, move)));
  const moved = new Map(moves.map((move) => [move.from, move.to]));
  for (const [index, move] of moves.entries()) {
    await fs.write(move.to, contentAt(move, contents[index] as Uint8Array, moved));
    await fs.remove(move.from);
  }
  return moves.map((move) => move.to);
};
