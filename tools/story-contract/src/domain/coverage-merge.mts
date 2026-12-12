import {
  type Counters,
  type FileCoverage,
  type FileMaps,
  hitsOf,
  type Range,
  type SessionRecord,
  sumCounters,
} from './coverage.mts';

/*
 * The sessions a run collected, merged: each file's counters summed over every session that
 * loaded the same instrumented source (the same hash), then joined to its maps. A file whose
 * source changed during the run (Metro reloaded it) has more than one hash; the one that ran
 * most is kept, and the file named, since the versions' counters cannot be added up.
 */

export type Merged = {
  readonly files: readonly FileCoverage[];
  /** Files with more than one version in the run, of which the busiest was kept. */
  readonly superseded: readonly string[];
};

const countersByHash = (sessions: readonly SessionRecord[]): Map<string, Counters[]> => {
  const byHash = new Map<string, Counters[]>();
  for (const session of sessions)
    for (const [hash, counters] of Object.entries(session.files))
      byHash.set(hash, [...(byHash.get(hash) ?? []), counters]);
  return byHash;
};

const busiest = (versions: readonly FileCoverage[]): FileCoverage =>
  versions.reduce((best, file) => (hitsOf(file) > hitsOf(best) ? file : best));

export const mergeSessions = (
  sessions: readonly SessionRecord[],
  maps: ReadonlyMap<string, FileMaps>,
): Merged => {
  const byPath = new Map<string, FileCoverage[]>();
  for (const [hash, all] of countersByHash(sessions)) {
    const fileMaps = maps.get(hash);
    if (fileMaps === undefined) continue;
    const file: FileCoverage = { ...fileMaps, ...sumCounters(all), hash };
    byPath.set(file.path, [...(byPath.get(file.path) ?? []), file]);
  }
  const versions = [...byPath.values()];
  return {
    files: versions.map(busiest).toSorted((a, b) => a.path.localeCompare(b.path)),
    superseded: versions
      .filter((all) => all.length > 1)
      .map((all) => String(all[0]?.path))
      .toSorted(),
  };
};

/** The sessions by the story they belong to, stories sorted; those before any story left out. */
export const sessionsByStory = (
  sessions: readonly SessionRecord[],
): Map<string, SessionRecord[]> => {
  const byStory = new Map<string, SessionRecord[]>();
  for (const session of sessions)
    if (session.story !== null)
      byStory.set(session.story, [...(byStory.get(session.story) ?? []), session]);
  return new Map([...byStory].toSorted(([a], [b]) => a.localeCompare(b)));
};

export type Tally = { readonly covered: number; readonly total: number };

export type FunctionHits = {
  readonly name: string;
  readonly line: number;
  /** Where the whole function is: what its key hashes (`function-keys.mts`). */
  readonly loc: Range;
  readonly hits: number;
};

export type FileSummary = {
  readonly path: string;
  readonly statements: Tally;
  readonly branches: Tally;
  readonly functions: readonly FunctionHits[];
};

const tally = (counts: readonly number[]): Tally => ({
  covered: counts.filter((count) => count > 0).length,
  total: counts.length,
});

export const summarize = (file: FileCoverage): FileSummary => ({
  path: file.path,
  statements: tally(Object.values(file.s)),
  branches: tally(Object.values(file.b).flat()),
  functions: Object.entries(file.fnMap).map(([key, entry]) => ({
    name: entry.name,
    line: entry.decl.start.line,
    loc: entry.loc,
    hits: file.f[key] ?? 0,
  })),
});

export type Totals = {
  readonly files: number;
  readonly statements: Tally;
  readonly branches: Tally;
  readonly functions: Tally;
};

const add = (a: Tally, b: Tally): Tally => ({
  covered: a.covered + b.covered,
  total: a.total + b.total,
});

const NONE: Tally = { covered: 0, total: 0 };

export const totalsOf = (summaries: readonly FileSummary[]): Totals => ({
  files: summaries.length,
  statements: summaries.map((file) => file.statements).reduce(add, NONE),
  branches: summaries.map((file) => file.branches).reduce(add, NONE),
  functions: summaries.map((file) => tally(file.functions.map((fn) => fn.hits))).reduce(add, NONE),
});

/** A tally as a percentage with one decimal; 100 for nothing to cover. */
export const percent = ({ covered, total }: Tally): number =>
  total === 0 ? 100 : Math.round((covered / total) * 1000) / 10;
