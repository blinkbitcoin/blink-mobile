import { type FileCoverage, type SessionRecord, stepsOf } from '../domain/coverage.mts';
import type { CoverageConfig } from '../domain/coverage-config.mts';
import {
  type CoverageReport,
  coverageGaps,
  parseDecisions,
  parseKnip,
} from '../domain/coverage-gaps.mts';
import {
  type FileSummary,
  mergeSessions,
  sessionsByStory,
  summarize,
  totalsOf,
} from '../domain/coverage-merge.mts';
import { fail } from '../domain/errors.mts';
import { globBase, scopeMatcher } from '../domain/glob.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { CoverageReporter, GapRenderer } from '../ports/coverage-reporter.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { Logger } from '../ports/logger.mts';
import type { CoverageStore } from './coverage-store.mts';

/*
 * What a coverage run collected, reported: merged into istanbul's reports under `out`, the
 * coverage of each story beside them (`stories.json`), and what no story reaches in
 * e2e-gaps.md, compared with Jest's coverage and knip's findings and shown with the product
 * owner's verdicts. Only what the stories' own steps ran counts, not their setup or the
 * state they started in (`stepsOf`); what only those ran is a gap marked "setup only". Only
 * the files in scope count; paths are relative to the root.
 */

export type ReportCoverageDeps = {
  readonly fs: FileSystem;
  readonly store: CoverageStore;
  readonly reporter: CoverageReporter;
  readonly renderGaps: GapRenderer;
  readonly logger: Logger;
};

export type ReportCoverageInput = {
  /** The coverage section, paths absolute. */
  readonly coverage: CoverageConfig;
  /** Where e2e-gaps.md goes: the consumer's reports directory. */
  readonly reports: string;
  /** Each variant's result in its latest run, by variant name (`run-history.mts`). */
  readonly results?: ReadonlyMap<string, 'green' | 'red'>;
};

/**
 * The variant a story's coverage is for: its flow stem (`<namespace>/<area>/<id>--<slug>`, or
 * `<area>/<id>--<slug>`) without the area, as a run names it.
 */
export const variantOfStory = (story: string): string => {
  const parts = story.split('/');
  return [...parts.slice(0, -2), parts.at(-1)].join('/');
};

export const GAPS_FILE = 'e2e-gaps.md';
export const STORIES_FILE = 'stories.json';

const readJson = async (fs: FileSystem, file: string | null): Promise<unknown> => {
  const bytes = file === null ? null : await fs.read(file);
  if (bytes === null) return null;
  try {
    return JSON.parse(toText(bytes));
  } catch (error) {
    return fail('config', `${file} is not JSON: ${(error as Error).message}`);
  }
};

const relativeTo = (root: string) => (file: string) =>
  file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file;

/** Every file in scope, relative to the root: listed under each include glob's base. */
const scopeFiles = async (fs: FileSystem, coverage: CoverageConfig): Promise<string[]> => {
  const inScope = scopeMatcher(coverage);
  const listed = await Promise.all(
    coverage.include.map(async (glob) => {
      const base = globBase(glob);
      const under = await fs.list(base === '' ? coverage.root : `${coverage.root}/${base}`);
      return under.map((file) => (base === '' ? file : `${base}/${file}`));
    }),
  );
  return [...new Set(listed.flat().filter(inScope))].toSorted();
};

/** Each file's summary with its path relative to the root, only those in scope. */
const summariesIn = (files: readonly FileCoverage[], coverage: CoverageConfig) => {
  const relative = relativeTo(coverage.root);
  const inScope = scopeMatcher(coverage);
  return files
    .map((file) => ({ ...summarize(file), path: relative(file.path) }))
    .filter((summary) => inScope(summary.path));
};

const jestOf = async (deps: ReportCoverageDeps, coverage: CoverageConfig) => {
  const raw = await readJson(deps.fs, coverage.jest);
  if (coverage.jest !== null && raw === null)
    deps.logger.warn(`coverage: no Jest report at ${coverage.jest}, so none to compare with`);
  if (raw === null) return null;
  const files = Object.values(raw as Record<string, FileCoverage>);
  return new Map(summariesIn(files, coverage).map((summary) => [summary.path, summary]));
};

const knipOf = async (deps: ReportCoverageDeps, coverage: CoverageConfig) => {
  const raw = await readJson(deps.fs, coverage.knip);
  if (coverage.knip !== null && raw === null)
    deps.logger.warn(`coverage: no knip report at ${coverage.knip}, so none to compare with`);
  return raw === null ? null : parseKnip(raw);
};

/** What a story's own steps ran, and what its starting state alone ran. */
type StoryCoverage = {
  /** The story's result in its latest run: null when no run of it is recorded. */
  readonly result: 'green' | 'red' | null;
  readonly steps: ReturnType<typeof totalsOf> & { readonly paths: readonly string[] };
  /** Files in scope its sessions ran before its steps began, and its steps did not. */
  readonly startOnly: readonly string[];
};

type Loaded = Awaited<ReturnType<CoverageStore['load']>>;

/** The files of which something ran. */
const ran = (summaries: readonly FileSummary[]) =>
  summaries.filter((file) => file.statements.covered > 0);

const pathsOf = (summaries: readonly FileSummary[]) => summaries.map((file) => file.path);

/** Each session as its story's steps ran it (`stepsOf`): setup and starting state left out. */
const stepsOnly = (sessions: readonly SessionRecord[]) =>
  sessions.map((session) => ({ ...session, files: stepsOf(session) }));

const storyCoverage = (
  sessions: readonly SessionRecord[],
  loaded: Loaded,
  {
    coverage,
    result,
  }: { readonly coverage: CoverageConfig; readonly result: StoryCoverage['result'] },
): StoryCoverage => {
  const merged = (all: readonly SessionRecord[]) =>
    ran(summariesIn(mergeSessions(all, loaded.maps).files, coverage));
  const steps = merged(stepsOnly(sessions));
  const reached = new Set(pathsOf(steps));
  return {
    result,
    steps: { ...totalsOf(steps), paths: pathsOf(steps) },
    startOnly: pathsOf(merged(sessions)).filter((file) => !reached.has(file)),
  };
};

const storiesOf = (
  loaded: Loaded,
  coverage: CoverageConfig,
  results: ReadonlyMap<string, 'green' | 'red'>,
): Record<string, StoryCoverage> =>
  Object.fromEntries(
    [...sessionsByStory(loaded.sessions)].map(([story, sessions]) => [
      story,
      storyCoverage(sessions, loaded, {
        coverage,
        result: results.get(variantOfStory(story)) ?? null,
      }),
    ]),
  );

/** The green stories, and the files their steps ran between them. */
const greenOf = (stories: Readonly<Record<string, StoryCoverage>>) => {
  const green = Object.values(stories).filter((story) => story.result === 'green');
  return {
    stories: green.length,
    files: new Set(green.flatMap((story) => story.steps.paths)).size,
  };
};

/** The text of each loaded file with a function no story called: what keys those functions. */
const sourcesOf = async (fs: FileSystem, root: string, summaries: readonly FileSummary[]) => {
  const files = summaries.filter((file) => file.functions.some((fn) => fn.hits === 0));
  const texts = await Promise.all(files.map((file) => fs.read(`${root}/${file.path}`)));
  return new Map(
    files.flatMap((file, index) => {
      const bytes = texts[index];
      return bytes === null || bytes === undefined ? [] : [[file.path, toText(bytes)] as const];
    }),
  );
};

const NOTHING =
  'no coverage collected: run the flows with `run --coverage` against `fixtures --coverage`, on an app Metro bundled with STORY_COVERAGE=1';

/** What any part of any flow ran, by path: what tells a gap that setup alone reached. */
const everythingRan = (loaded: Loaded, coverage: CoverageConfig) =>
  new Map(
    ran(summariesIn(mergeSessions(loaded.sessions, loaded.maps).files, coverage)).map((file) => [
      file.path,
      file,
    ]),
  );

export const reportCoverage = async (
  deps: ReportCoverageDeps,
  { coverage, reports, results = new Map() }: ReportCoverageInput,
): Promise<CoverageReport> => {
  const loaded = await deps.store.load();
  if (loaded.sessions.length === 0) fail('coverage', NOTHING);
  const merged = mergeSessions(stepsOnly(loaded.sessions), loaded.maps);
  const reached = ran(summariesIn(merged.files, coverage));
  const reachedPaths = new Set(pathsOf(reached));
  const relative = relativeTo(coverage.root);
  // istanbul's reports: what the stories' own steps ran.
  await deps.reporter.write(
    merged.files.filter((file) => reachedPaths.has(relative(file.path))),
    coverage.out,
  );
  const stories = storiesOf(loaded, coverage, results);
  await deps.fs.write(
    `${coverage.out}/${STORIES_FILE}`,
    toBytes(`${JSON.stringify(stories, null, 2)}\n`),
  );
  const scope = await scopeFiles(deps.fs, coverage);
  const report: CoverageReport = {
    scope: scope.length,
    loaded: totalsOf(reached),
    stories: Object.keys(stories).length,
    green: greenOf(stories),
    superseded: merged.superseded.map(relative),
    gaps: coverageGaps({
      scope,
      loaded: reached,
      sources: await sourcesOf(deps.fs, coverage.root, reached),
      setup: everythingRan(loaded, coverage),
      jest: await jestOf(deps, coverage),
      knip: await knipOf(deps, coverage),
      decisions: parseDecisions(await readJson(deps.fs, coverage.decisions)),
    }),
  };
  await deps.fs.write(`${reports}/${GAPS_FILE}`, toBytes(deps.renderGaps(report)));
  return report;
};
