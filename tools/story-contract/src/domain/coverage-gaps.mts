import { configRecord } from './config.mts';
import { type FileSummary, percent, type Totals } from './coverage-merge.mts';
import { fail } from './errors.mts';
import { functionKeys } from './function-keys.mts';

/*
 * What no story reaches: files no flow ever loaded, and functions of loaded files no flow
 * ever called. Each gap is shown with what the unit tests make of it (Jest's coverage) and
 * whether knip finds it unused, and with the product owner's verdict on it, if any: it needs
 * a story, it is dead code to delete, or it is kept for a reason no story will show. A verdict
 * is keyed by the file, or the file and function (`app/x.ts#name`); a verdict on what is no
 * longer a gap is listed as stale.
 */

export const VERDICTS = ['needs-story', 'delete', 'keep'] as const;

export type Verdict = (typeof VERDICTS)[number];

export type Decision = { readonly verdict: Verdict; readonly reason: string | null };

export type Decisions = ReadonlyMap<string, Decision>;

const KEEP = /^keep: (.+)$/;

const decisionOf = (key: string, value: unknown): Decision => {
  if (value === 'needs-story' || value === 'delete') return { verdict: value, reason: null };
  const reason = typeof value === 'string' ? KEEP.exec(value)?.[1] : undefined;
  return reason === undefined
    ? fail('config', `coverage decision "${key}" must be needs-story, delete or "keep: <reason>"`)
    : { verdict: 'keep', reason: reason.trim() };
};

/** The decisions file's object, or none when there is no file. */
export const parseDecisions = (raw: unknown): Decisions =>
  raw === null
    ? new Map()
    : new Map(
        Object.entries(configRecord(raw, 'the coverage decisions')).map(([key, value]) => [
          key,
          decisionOf(key, value),
        ]),
      );

/** What knip reports unused: whole files, and exports by file. */
export type KnipFindings = {
  readonly files: ReadonlySet<string>;
  readonly exports: ReadonlyMap<string, ReadonlySet<string>>;
};

type KnipRow = {
  readonly file?: unknown;
  readonly files?: unknown;
  readonly exports?: unknown;
};

const namesOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((item) =>
        typeof (item as { name?: unknown }).name === 'string'
          ? [(item as { name: string }).name]
          : [],
      )
    : [];

/** A `knip --reporter json` report: `{ issues: [{ file, files: [...], exports: [{ name }] }] }`. */
export const parseKnip = (raw: unknown): KnipFindings => {
  const issues = (raw as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return fail('config', 'the knip report has no issues list');
  const rows = (issues as KnipRow[]).filter((row) => typeof row.file === 'string');
  return {
    files: new Set(
      rows
        .filter((row) => Array.isArray(row.files) && row.files.length > 0)
        .map((row) => String(row.file)),
    ),
    exports: new Map(rows.map((row) => [String(row.file), new Set(namesOf(row.exports))])),
  };
};

export type Gap = {
  /** What a decision is keyed by: the file, or `file#function`. */
  readonly key: string;
  readonly file: string;
  /** The function, for a function no flow called; null for a file no flow loaded. */
  readonly fn: { readonly name: string; readonly line: number } | null;
  /** What Jest's coverage says of it; null without a Jest report. */
  readonly jest: string | null;
  /** What knip says of it; null when knip has nothing, or there is no knip report. */
  readonly knip: string | null;
  /**
   * Whether the flows ran it, but only in their setup or the state a story started in (a
   * developer-screen login, the app starting): no story's own steps did.
   */
  readonly setup: boolean;
  readonly decision: Decision | null;
};

export type Gaps = {
  readonly neverLoaded: readonly Gap[];
  readonly uncalled: readonly Gap[];
  /** Decisions on what is no longer a gap. */
  readonly stale: readonly string[];
};

export type GapInput = {
  /** Every file in scope, relative to the root. */
  readonly scope: readonly string[];
  /** What the stories' own steps ran, by file, paths relative to the root. */
  readonly loaded: readonly FileSummary[];
  /** What any part of any flow ran, setup included, by path. */
  readonly setup: ReadonlyMap<string, FileSummary>;
  /** The text of the loaded files, by path: what their unnamed functions are keyed by. */
  readonly sources: ReadonlyMap<string, string>;
  /** Jest's coverage of each file, relative to the root; null without a Jest report. */
  readonly jest: ReadonlyMap<string, FileSummary> | null;
  readonly knip: KnipFindings | null;
  readonly decisions: Decisions;
};

const fileJest = (input: GapInput, file: string): string | null => {
  if (input.jest === null) return null;
  const summary = input.jest.get(file);
  return summary === undefined
    ? 'not in its report'
    : `${percent(summary.statements)}% of statements`;
};

const fnJest = (input: GapInput, file: string, fn: { name: string; line: number }) => {
  if (input.jest === null) return null;
  const match = input.jest
    .get(file)
    ?.functions.find((other) => other.name === fn.name && other.line === fn.line);
  if (match === undefined) return 'not in its report';
  return match.hits > 0 ? 'called' : 'not called';
};

const fileKnip = (input: GapInput, file: string): string | null =>
  input.knip?.files.has(file) === true ? 'unused file' : null;

const fnKnip = (input: GapInput, file: string, name: string): string | null =>
  input.knip?.exports.get(file)?.has(name) === true ? 'unused export' : null;

/** Undecided first, then by key. */
const ordered = (gaps: readonly Gap[]): Gap[] =>
  gaps.toSorted(
    (a, b) =>
      Number(a.decision !== null) - Number(b.decision !== null) || a.key.localeCompare(b.key),
  );

/** Whether any part of any flow called the function: its setup, if not its steps. */
const ranInSetup = (input: GapInput, file: string, fn: { name: string; line: number }) =>
  input.setup
    .get(file)
    ?.functions.some(
      (other) => other.name === fn.name && other.line === fn.line && other.hits > 0,
    ) === true;

const uncalledOf = (input: GapInput, file: FileSummary): Gap[] => {
  const keys = functionKeys(file.path, file.functions, input.sources.get(file.path) ?? null);
  return file.functions
    .map((fn, index) => ({ fn, key: String(keys[index]) }))
    .filter(({ fn }) => fn.hits === 0)
    .map(({ fn, key }) => ({
      key,
      file: file.path,
      fn: { name: fn.name, line: fn.line },
      jest: fnJest(input, file.path, fn),
      knip: fnKnip(input, file.path, fn.name),
      setup: ranInSetup(input, file.path, fn),
      decision: input.decisions.get(key) ?? null,
    }));
};

export const coverageGaps = (input: GapInput): Gaps => {
  const loaded = new Set(input.loaded.map((file) => file.path));
  const neverLoaded = input.scope
    .filter((file) => !loaded.has(file))
    .map((file) => ({
      key: file,
      file,
      fn: null,
      jest: fileJest(input, file),
      knip: fileKnip(input, file),
      setup: input.setup.has(file),
      decision: input.decisions.get(file) ?? null,
    }));
  const uncalled = input.loaded.flatMap((file) => uncalledOf(input, file));
  const keys = new Set([...neverLoaded, ...uncalled].map((gap) => gap.key));
  return {
    neverLoaded: ordered(neverLoaded),
    uncalled: ordered(uncalled),
    stale: [...input.decisions.keys()].filter((key) => !keys.has(key)).toSorted(),
  };
};

/** What `coverage` found, as e2e-gaps.md shows it. */
export type CoverageReport = {
  /** The files in scope. */
  readonly scope: number;
  /** The files in scope the flows loaded, and how much of them ran. */
  readonly loaded: Totals;
  /** The stories that sent coverage. */
  readonly stories: number;
  /**
   * The stories green in their latest run, and the files their steps ran: the coverage a
   * passing test stands behind, where a red story's counts only up to the step it failed at.
   */
  readonly green: { readonly stories: number; readonly files: number };
  /** Files with more than one version in the run (`coverage-merge.mts`). */
  readonly superseded: readonly string[];
  readonly gaps: Gaps;
};
