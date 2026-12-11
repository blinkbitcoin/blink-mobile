import { featureProblems, treeProblems } from '../domain/consistency.mts';
import { fail, StoryContractError } from '../domain/errors.mts';
import { LAYOUT } from '../domain/layout.mts';
import { type ManifestEntry, parseManifest } from '../domain/manifest.mts';
import { listLines, toText } from '../domain/text.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { readOwned } from './owned-tree.mts';

export type VerifyDeps = { readonly fs: FileSystem; readonly features: FeatureParser };

export type VerifyResult = {
  readonly stories: number;
  readonly scenarios: number;
  readonly files: number;
};

type Owned = ReadonlyMap<string, Uint8Array>;

/** A feature's problems; a file that does not parse is one, a missing one treeProblems reports. */
const checkFeature = (deps: VerifyDeps, owned: Owned, entry: ManifestEntry): string[] => {
  const bytes = owned.get(entry.file);
  if (bytes === undefined) return [];
  try {
    return featureProblems(entry, deps.features.parse(entry.file, toText(bytes)));
  } catch (error) {
    if (error instanceof StoryContractError) return [error.message];
    throw error;
  }
};

/**
 * Checks the imported tree against its own index.json, with no network: every feature parses
 * and carries the tags and scenarios the index lists, nothing is missing or stray, and every
 * copied shot the index names is there. It cannot tell whether upstream has moved on; the
 * import's --check does that.
 */
export const verifyStories = async (deps: VerifyDeps, outputDir: string): Promise<VerifyResult> => {
  const owned = await readOwned(deps.fs, outputDir);
  const index =
    owned.get(LAYOUT.index) ??
    fail('not-imported', `${outputDir} has no ${LAYOUT.index}: run the import first`);
  const entries = parseManifest(toText(index));
  const problems = [
    ...treeProblems(entries, new Set(owned.keys())),
    ...entries.flatMap((entry) => checkFeature(deps, owned, entry)),
  ];
  if (problems.length > 0)
    fail(
      'inconsistent',
      `${outputDir} is not consistent with its index.json:\n${listLines(problems)}`,
    );
  return {
    stories: entries.length,
    scenarios: entries.reduce((total, entry) => total + entry.scenarios.length, 0),
    files: owned.size,
  };
};
