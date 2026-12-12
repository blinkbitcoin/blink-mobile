import type { Range } from './coverage.mts';
import type { FunctionHits } from './coverage-merge.mts';
import { contentHash } from './hash.mts';

/*
 * What a verdict on a function is keyed by: `file#name` for a function whose name is its
 * own in the file. istanbul names an unnamed function by counting (`(anonymous_3)`), a
 * number every unnamed function above it shifts, so an unnamed function, and a named one
 * whose name the file repeats, is keyed by a hash of its own text instead, whitespace left
 * out: `file#(anonymous):1a2b3c4d`. Moving it or changing other code keeps its key;
 * changing it gives it a new one, and the verdict on the old one is listed as stale.
 */

const ANONYMOUS = /^\(anonymous_\d+\)$/;

/** The text a range covers: lines from 1, columns from 0. */
export const textOf = (source: string, { start, end }: Range): string => {
  const lines = source.split('\n').slice(start.line - 1, end.line);
  if (lines.length === 0) return '';
  const last = lines.length - 1;
  lines[last] = String(lines[last]).slice(0, end.column);
  lines[0] = String(lines[0]).slice(start.column);
  return lines.join('\n');
};

const fingerprint = (source: string, range: Range): string =>
  contentHash(textOf(source, range).replace(/\s+/g, '')).slice('sha256:'.length).slice(0, 8);

/** Each function's label: its name when that is its own, else what its text hashes to. */
const labelOf = (fn: FunctionHits, source: string | null, repeated: ReadonlySet<string>) => {
  const anonymous = ANONYMOUS.test(fn.name);
  if (!anonymous && !repeated.has(fn.name)) return fn.name;
  const name = anonymous ? '(anonymous)' : fn.name;
  return source === null ? `${name}@${fn.line}` : `${name}:${fingerprint(source, fn.loc)}`;
};

const repeatedNames = (functions: readonly FunctionHits[]): Set<string> => {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of functions) (seen.has(name) ? repeated : seen).add(name);
  return repeated;
};

/**
 * The key of each of a file's functions, in their order; null source: the file's text could
 * not be read, and an unnamed function falls back to its line. Two functions with the same
 * text in a file are told apart by their order (`~2`).
 */
export const functionKeys = (
  file: string,
  functions: readonly FunctionHits[],
  source: string | null,
): string[] => {
  const repeated = repeatedNames(functions);
  const counts = new Map<string, number>();
  return functions.map((fn) => {
    const label = labelOf(fn, source, repeated);
    const count = (counts.get(label) ?? 0) + 1;
    counts.set(label, count);
    return `${file}#${label}${count === 1 ? '' : `~${count}`}`;
  });
};
