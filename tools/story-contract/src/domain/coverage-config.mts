import { type ConfigFields, configRecord, configText } from './config.mts';
import { fail } from './errors.mts';

/*
 * The `contract.coverage` section: which of the app's files E2E coverage counts, the script
 * that tells the fixture service which story a flow is, and where what the app sends, the
 * merged reports, the product owner's verdicts and the reports compared against (Jest's
 * coverage, knip's unused files and exports) are. Paths are relative to the config module;
 * the globs to `root`, the app's root. See docs/coverage.md.
 */

export type CoverageConfig = {
  /** The app's root: the globs, and the paths in the reports, are relative to it. */
  readonly root: string;
  /** The files coverage counts (`app/**\/*.{ts,tsx}`), as globs. */
  readonly include: readonly string[];
  /** Files left out of them (generated code, tests), as globs. */
  readonly exclude: readonly string[];
  /** The script every flow runs after launch to say which story it is (`maestro/story-start.js`). */
  readonly storyScript: string;
  /** Where the fixture service keeps what the app sends while flows run; meant to be ignored. */
  readonly raw: string;
  /** Where `coverage` writes the merged reports (lcov, html, json-summary, per story). */
  readonly out: string;
  /** The product owner's verdicts on uncovered code (`coverage-decisions.json`). */
  readonly decisions: string;
  /** A Jest `coverage-final.json` to compare with; null: none. */
  readonly jest: string | null;
  /** A `knip --reporter json` report to compare with; null: none. */
  readonly knip: string | null;
};

const DEFAULTS = {
  root: '.',
  raw: '.cache/coverage',
  out: 'coverage-e2e',
  decisions: 'coverage-decisions.json',
} as const;

const globs = (fields: ConfigFields, key: string, required: boolean): string[] => {
  const value = fields[key] ?? (required ? undefined : []);
  const valid =
    Array.isArray(value) &&
    (value.length > 0 || !required) &&
    value.every((item) => typeof item === 'string' && item !== '');
  return valid
    ? (value as string[])
    : fail(
        'config',
        `contract.coverage.${key} must be a list of globs${required ? '' : ' or left out'}`,
      );
};

const optional = (fields: ConfigFields, key: string): string | null =>
  fields[key] === undefined ? null : configText(fields, key);

/** The section, or null when the consumer has none (or null) and so collects no coverage. */
export const parseCoverageConfig = (raw: unknown): CoverageConfig | null => {
  if (raw === undefined || raw === null) return null;
  const fields = configRecord(raw, 'contract.coverage');
  return {
    root: configText(fields, 'root', DEFAULTS.root),
    include: globs(fields, 'include', true),
    exclude: globs(fields, 'exclude', false),
    storyScript: configText(fields, 'storyScript'),
    raw: configText(fields, 'raw', DEFAULTS.raw),
    out: configText(fields, 'out', DEFAULTS.out),
    decisions: configText(fields, 'decisions', DEFAULTS.decisions),
    jest: optional(fields, 'jest'),
    knip: optional(fields, 'knip'),
  };
};
