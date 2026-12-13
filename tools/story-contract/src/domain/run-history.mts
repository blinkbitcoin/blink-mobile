import { fail } from './errors.mts';

/*
 * The results of past runs, per variant, to tell a flaky flow from a failing one: a variant
 * that passed and failed with the same flow at the same commit is flaky, whatever its last
 * run said. Runs from a working tree with changes have no commit, since what ran may differ
 * between them; they are kept but never judged.
 */

export type HistoryEntry = {
  /** When it ran (ISO 8601). */
  readonly at: string;
  /** The commit it ran at, or null for a working tree with changes. */
  readonly commit: string | null;
  /** A hash of the flow file that ran. */
  readonly flow: string;
  readonly status: 'green' | 'red';
  readonly reason: string;
};

export type RunHistory = {
  readonly formatVersion: 1;
  readonly variants: Readonly<Record<string, readonly HistoryEntry[]>>;
};

export const EMPTY_HISTORY: RunHistory = { formatVersion: 1, variants: {} };

/** How many runs of each variant are kept. */
export const HISTORY_LIMIT = 20;

export type RunRecord = {
  readonly id: string;
  readonly flow: string;
  readonly status: 'green' | 'red';
  readonly reason: string;
};

/** A history file's contents, or the empty history for none; anything else fails. */
export const parseRunHistory = (raw: unknown, file: string): RunHistory => {
  if (raw === null || raw === undefined) return EMPTY_HISTORY;
  const history = raw as Partial<RunHistory>;
  return history.formatVersion === 1 &&
    typeof history.variants === 'object' &&
    history.variants !== null
    ? (history as RunHistory)
    : fail('config', `${file} is not a run history (formatVersion 1); delete it to start afresh`);
};

/** The history with this run's results added, the oldest dropped past the limit. */
export const recordRun = (
  history: RunHistory,
  records: readonly RunRecord[],
  run: { readonly at: string; readonly commit: string | null },
): RunHistory => {
  const variants = { ...history.variants };
  for (const { id, flow, status, reason } of records) {
    const entry: HistoryEntry = { at: run.at, commit: run.commit, flow, status, reason };
    variants[id] = [...(variants[id] ?? []), entry].slice(-HISTORY_LIMIT);
  }
  return { formatVersion: 1, variants };
};

export type Flaky = {
  readonly id: string;
  readonly commit: string;
  readonly green: number;
  readonly red: number;
  /** Why it last failed with that flow at that commit. */
  readonly lastReason: string;
};

const flakyOf = (id: string, entries: readonly HistoryEntry[]): Flaky[] => {
  const groups = new Map<string, HistoryEntry[]>();
  for (const entry of entries)
    if (entry.commit !== null) {
      const key = `${entry.commit} ${entry.flow}`;
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
  return [...groups.values()].flatMap((group) => {
    const reds = group.filter((entry) => entry.status === 'red');
    const green = group.length - reds.length;
    const last = reds.at(-1);
    return green === 0 || last === undefined
      ? []
      : [{ id, commit: String(last.commit), green, red: reds.length, lastReason: last.reason }];
  });
};

/** The variants that both passed and failed with one flow at one commit, by id. */
export const flakyVariants = (history: RunHistory): Flaky[] =>
  Object.entries(history.variants).flatMap(([id, entries]) => flakyOf(id, entries));

/** Each variant's result in its latest run, by variant name. */
export const latestResults = (history: RunHistory): Map<string, 'green' | 'red'> =>
  new Map(
    Object.entries(history.variants).flatMap(([id, entries]) => {
      const last = entries.at(-1);
      return last === undefined ? [] : [[id, last.status] as const];
    }),
  );
