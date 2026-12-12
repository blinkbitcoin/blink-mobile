import { fail } from './errors.mts';

/*
 * E2E coverage as istanbul counts it, in the shapes the app sends and the reports read. The
 * app's instrumented modules count into `__coverage__`, one entry per file: its maps (where
 * each statement, function and branch is) and its counters (how often each ran), with the
 * hash of the instrumented source. Maps are large and the same for every launch, so the app
 * sends a file's maps only when the fixture service asks for them, once per run, and its
 * counters each time they change. A launch is a session; each session belongs to the story
 * whose flow started last before it sent.
 */

export type Position = { readonly line: number; readonly column: number };
export type Range = { readonly start: Position; readonly end: Position };

export type FunctionEntry = { readonly name: string; readonly decl: Range; readonly loc: Range };
export type BranchEntry = {
  readonly type: string;
  readonly loc: Range;
  readonly locations: readonly Range[];
};

/** Where a file's statements, functions and branches are: the same for every launch. */
export type FileMaps = {
  readonly path: string;
  readonly statementMap: Readonly<Record<string, Range>>;
  readonly fnMap: Readonly<Record<string, FunctionEntry>>;
  readonly branchMap: Readonly<Record<string, BranchEntry>>;
};

/** How often each statement, function and branch path of a file ran. */
export type Counters = {
  readonly s: Readonly<Record<string, number>>;
  readonly f: Readonly<Record<string, number>>;
  readonly b: Readonly<Record<string, readonly number[]>>;
};

/** One file's coverage, as istanbul's FileCoverage data. */
export type FileCoverage = FileMaps & Counters & { readonly hash: string };

export type PostedFile = {
  readonly hash: string;
  readonly counters: Counters;
  /** Sent when the service asked for them. */
  readonly maps: FileMaps | null;
};

export type CoveragePost = { readonly session: string; readonly files: readonly PostedFile[] };

/**
 * Where a flow is: its setup (the launch, then the fixtures and switches that bring the app
 * into the story's state, such as logging in through a developer screen), its steps (the
 * story itself), and its end, once the steps are done. Only what the steps run counts.
 */
export const PHASES = ['setup', 'steps', 'end'] as const;

export type Phase = (typeof PHASES)[number];

/** What the service keeps of a session: its story, its phase, and its counters by hash. */
export type SessionRecord = {
  readonly session: string;
  readonly story: string | null;
  /** `steps` once it sent during the story's steps; `setup` while it only sent before them. */
  readonly phase: Phase;
  /** When the service first heard from it, counted from 0: the order the sessions began in. */
  readonly seq: number;
  readonly files: Readonly<Record<string, Counters>>;
  /**
   * Its counters when its story's steps began, by hash: the story's starting state, which
   * its steps' own coverage is counted from. Null for a session that began after that.
   */
  readonly start: Readonly<Record<string, Counters>> | null;
};

/** A session or file hash: it names a file the service writes, so nothing but a token. */
const TOKEN = /^[\w-]{1,128}$/;

const refuse = (message: string): never => fail('fixture', `coverage: ${message}`);

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const token = (value: unknown, what: string): string =>
  typeof value === 'string' && TOKEN.test(value) ? value : refuse(`${what} must be a token`);

const countersOf = (entry: Readonly<Record<string, unknown>>, hash: string): Counters =>
  isRecord(entry.s) && isRecord(entry.f) && isRecord(entry.b)
    ? ({ s: entry.s, f: entry.f, b: entry.b } as Counters)
    : refuse(`file ${hash} has no counters`);

const mapsOf = (entry: Readonly<Record<string, unknown>>, hash: string): FileMaps | null => {
  if (entry.statementMap === undefined) return null;
  const valid =
    typeof entry.path === 'string' &&
    isRecord(entry.statementMap) &&
    isRecord(entry.fnMap) &&
    isRecord(entry.branchMap);
  if (!valid) return refuse(`file ${hash} has incomplete maps`);
  const { path, statementMap, fnMap, branchMap } = entry as unknown as FileMaps;
  return { path, statementMap, fnMap, branchMap };
};

const postedFile = ([hash, entry]: [string, unknown]): PostedFile => {
  const fields = isRecord(entry) ? entry : refuse(`file ${hash} is not an object`);
  return {
    hash: token(hash, 'a file hash'),
    counters: countersOf(fields, hash),
    maps: mapsOf(fields, hash),
  };
};

/** `{ session, files: { <hash>: { s, f, b, [path, statementMap, fnMap, branchMap] } } }`. */
export const parseCoveragePost = (body: unknown): CoveragePost => {
  const fields = isRecord(body) ? body : refuse('the body must be an object');
  const files = isRecord(fields.files) ? fields.files : refuse('files must be an object');
  return {
    session: token(fields.session, 'session'),
    files: Object.entries(files).map(postedFile),
  };
};

const sumInto = (into: Record<string, number>, from: Readonly<Record<string, number>>) => {
  for (const [key, count] of Object.entries(from)) into[key] = (into[key] ?? 0) + count;
};

const sumBranches = (
  into: Record<string, number[]>,
  from: Readonly<Record<string, readonly number[]>>,
) => {
  for (const [key, counts] of Object.entries(from)) {
    const sums = into[key] ?? counts.map(() => 0);
    into[key] = sums.map((sum, index) => sum + (counts[index] ?? 0));
  }
};

/** The counters of the same file, summed. */
export const sumCounters = (all: readonly Counters[]): Counters => {
  const s: Record<string, number> = {};
  const f: Record<string, number> = {};
  const b: Record<string, number[]> = {};
  for (const counters of all) {
    sumInto(s, counters.s);
    sumInto(f, counters.f);
    sumBranches(b, counters.b);
  }
  return { s, f, b };
};

const lessInto = (from: Readonly<Record<string, number>>, less: Readonly<Record<string, number>>) =>
  Object.fromEntries(
    Object.entries(from).map(([key, count]) => [key, Math.max(0, count - (less[key] ?? 0))]),
  );

/** What ran since `less` was counted: the counters less those, never below none. */
export const lessCounters = (from: Counters, less: Counters | undefined): Counters =>
  less === undefined
    ? from
    : {
        s: lessInto(from.s, less.s),
        f: lessInto(from.f, less.f),
        b: Object.fromEntries(
          Object.entries(from.b).map(([key, counts]) => [
            key,
            counts.map((count, index) => Math.max(0, count - (less.b[key]?.[index] ?? 0))),
          ]),
        ),
      };

/**
 * What a session's story's own steps ran: its counters less its starting state. A session
 * that never sent during the steps ran none of them; one that began after they began, all.
 */
export const stepsOf = (session: SessionRecord): Readonly<Record<string, Counters>> => {
  if (session.phase === 'setup') return {};
  const { start } = session;
  if (start === null) return session.files;
  return Object.fromEntries(
    Object.entries(session.files).map(([hash, counters]) => [
      hash,
      lessCounters(counters, start[hash]),
    ]),
  );
};

/** Every count of a file's counters added up: how much of it ran, as one number. */
export const hitsOf = ({ s, f, b }: Counters): number =>
  [...Object.values(s), ...Object.values(f), ...Object.values(b).flat()].reduce(
    (sum, count) => sum + count,
    0,
  );
