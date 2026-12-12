import type { Counters, FileCoverage, FileMaps, Range } from '../../src/domain/coverage.mts';

/** A range on one line. */
export const at = (line: number): Range => ({
  start: { line, column: 0 },
  end: { line, column: 10 },
});

/** A file's maps: two statements, functions named as given (declared on lines 1, 2, …), one branch. */
export const mapsOf = (path: string, functions: readonly string[] = ['main']): FileMaps => ({
  path,
  statementMap: { '0': at(1), '1': at(2) },
  fnMap: Object.fromEntries(
    functions.map((name, index) => [
      String(index),
      { name, decl: at(index + 1), loc: at(index + 1) },
    ]),
  ),
  branchMap: { '0': { type: 'if', loc: at(1), locations: [at(1), at(2)] } },
});

/** Counters for those maps: statements, functions in order, and the branch's two paths. */
export const countersOf = (
  s: readonly [number, number],
  f: readonly number[],
  b: readonly [number, number] = [0, 0],
): Counters => ({
  s: { '0': s[0], '1': s[1] },
  f: Object.fromEntries(f.map((count, index) => [String(index), count])),
  b: { '0': [...b] },
});

export const fileCoverage = (maps: FileMaps, counters: Counters, hash = 'h1'): FileCoverage => ({
  ...maps,
  ...counters,
  hash,
});
