import { fail } from '../domain/errors.mts';
import { LAYOUT } from '../domain/layout.mts';
import type { ShotPlan } from '../domain/shots.mts';
import type { SourceRecord } from '../domain/source.mts';
import { type ImportSummary, summarize } from '../domain/stories.mts';
import { toText } from '../domain/text.mts';
import { diffTree, isEmptyDiff, type TreeDiff } from '../domain/tree.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { StorySource } from '../ports/story-source.mts';
import { type PlanDeps, planImport } from './import-plan.mts';
import { applyDiff, readOwned } from './owned-tree.mts';

export type ImportDeps = PlanDeps & { readonly source: StorySource; readonly fs: FileSystem };

export type ImportOptions = {
  /** Absolute path of the directory the stories are imported into. */
  readonly outputDir: string;
  /** The ref to import; null takes `defaultRef`, or under `check` the commit source.json pins. */
  readonly ref: string | null;
  readonly defaultRef: string;
  /** Re-derive everything and fail on any difference instead of writing. */
  readonly check: boolean;
  /** Skip, rather than fail, when the source cannot be reached. */
  readonly skipUnavailable: boolean;
  readonly shotsLimitBytes: number;
};

export type ImportSkipped = { readonly kind: 'skipped'; readonly reason: string };

export type ImportDone = {
  readonly kind: 'written' | 'checked';
  readonly source: string;
  readonly ref: string;
  readonly sha: string;
  readonly summary: ImportSummary;
  readonly shots: ShotPlan;
  readonly diff: TreeDiff;
  /** Under check, where `defaultRef` points now when that is not the pinned commit. */
  readonly newer: string | null;
};

export type ImportResult = ImportSkipped | ImportDone;

type Target = { readonly ref: string; readonly sha: string };

const MAX_LISTED = 20;

const pinnedTarget = async (deps: ImportDeps, options: ImportOptions): Promise<Target> => {
  const bytes = await deps.fs.read(`${options.outputDir}/${LAYOUT.source}`);
  if (bytes === null)
    return fail(
      'not-imported',
      `${options.outputDir} has no ${LAYOUT.source}: run the import first`,
    );
  const { ref, sha } = JSON.parse(toText(bytes)) as SourceRecord;
  return { ref, sha };
};

const resolvedTarget = async (deps: ImportDeps, ref: string): Promise<Target> => ({
  ref,
  sha: await deps.source.resolve(ref),
});

const pickTarget = (deps: ImportDeps, options: ImportOptions): Promise<Target> => {
  if (options.ref !== null) return resolvedTarget(deps, options.ref);
  return options.check ? pinnedTarget(deps, options) : resolvedTarget(deps, options.defaultRef);
};

const unavailable = async (deps: ImportDeps, options: ImportOptions): Promise<string | null> => {
  if (!options.skipUnavailable) return null;
  const availability = await deps.source.availability();
  return availability.ok ? null : availability.reason;
};

const describeDrift = (diff: TreeDiff): string => {
  const paths = [
    ...diff.changed.map((file) => `  differs or missing: ${file.path}`),
    ...diff.removed.map((path) => `  not upstream: ${path}`),
  ];
  const more = paths.length > MAX_LISTED ? [`  … and ${paths.length - MAX_LISTED} more`] : [];
  return [...paths.slice(0, MAX_LISTED), ...more].join('\n');
};

/** Where the default ref points now, when the check ran against an older pinned commit. */
const newerCommit = async (
  deps: ImportDeps,
  options: ImportOptions,
  target: Target,
): Promise<string | null> => {
  if (!options.check || options.ref !== null) return null;
  const latest = await deps.source.resolve(options.defaultRef);
  return latest === target.sha ? null : latest;
};

export const importStories = async (
  deps: ImportDeps,
  options: ImportOptions,
): Promise<ImportResult> => {
  const reason = await unavailable(deps, options);
  if (reason !== null) return { kind: 'skipped', reason };
  const target = await pickTarget(deps, options);
  const snapshot = await deps.source.fetch(target.sha);
  const plan = planImport(deps, snapshot, {
    ref: target.ref,
    shotsLimitBytes: options.shotsLimitBytes,
  });
  const diff = diffTree(plan.files, await readOwned(deps.fs, options.outputDir));
  if (options.check && !isEmptyDiff(diff)) {
    fail(
      'drift',
      `${options.outputDir} does not match ${deps.source.name}@${target.sha}:\n${describeDrift(diff)}`,
    );
  }
  if (!options.check) await applyDiff(deps.fs, options.outputDir, diff);
  return {
    kind: options.check ? 'checked' : 'written',
    source: deps.source.name,
    ...target,
    summary: summarize(plan.entries),
    shots: plan.shots,
    diff,
    newer: await newerCommit(deps, options, target),
  };
};
