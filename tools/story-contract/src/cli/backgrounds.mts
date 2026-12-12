import { gherkinParser } from '../adapters/gherkin-parser.mts';
import { markdownBackgrounds } from '../adapters/markdown-backgrounds.mts';
import { markdownStoriesParser } from '../adapters/markdown-stories-parser.mts';
import { draftBackgrounds } from '../app/draft-backgrounds.mts';
import { resolvePlans } from '../app/resolve-plans.mts';
import { fail } from '../domain/errors.mts';
import { LAYOUT } from '../domain/layout.mts';
import type { SourceRecord } from '../domain/source.mts';
import { toBytes, toText } from '../domain/text.mts';
import { importDeps } from './compose.mts';
import { configOf } from './config.mts';
import { prepare } from './contract-commands.mts';
import type { Command } from './run.mts';
import type { Runtime } from './runtime.mts';

/** Where the drafted area files go, under the output directory; meant to be ignored by git. */
export const DRAFTS_DIR = '.cache/backgrounds';
export const BACKGROUNDS_REPORT = 'backgrounds.md';

/** The commit the stories were imported from. */
const importedCommit = async (runtime: Runtime, outputDir: string): Promise<string> => {
  const bytes =
    (await runtime.fs.read(`${outputDir}/${LAYOUT.source}`)) ??
    fail('not-imported', `${outputDir} has no ${LAYOUT.source}: run the import first`);
  return (JSON.parse(toText(bytes)) as SourceRecord).sha;
};

/** Drafts the Backgrounds stories lack, into their area files, for upstream. */
export const backgroundsCommand: Command = async (args, runtime) => {
  const prepared = await prepare(args, runtime, { filter: args });
  const { config } = await configOf(args, runtime);
  const sha = await importedCommit(runtime, prepared.outputDir);
  const out = `${prepared.outputDir}/${DRAFTS_DIR}`;
  const { contract } = prepared;
  const result = await draftBackgrounds(
    {
      source: importDeps(config, runtime).source,
      parser: markdownStoriesParser(),
      features: gherkinParser(),
      fs: runtime.fs,
      resolve: (stories) => resolvePlans(prepared.deps, stories),
    },
    {
      stories: prepared.stories,
      outcomes: prepared.outcomes,
      background: contract.background,
      namespaces: contract.namespaces,
      sha,
      out,
    },
  );
  const report = `${contract.reports}/${BACKGROUNDS_REPORT}`;
  await runtime.fs.write(
    report,
    toBytes(markdownBackgrounds({ ...result, repo: config.source.repo, sha, out })),
  );
  const drafted = result.drafts.filter(
    (draft) => draft.kind === 'drafted' || draft.kind === 'rules',
  ).length;
  runtime.logger.info(
    `backgrounds: ${drafted - result.rejected.length} drafted into ${result.written.length} area files in ${out}; ${result.rejected.length} rejected; see ${report}`,
  );
};
