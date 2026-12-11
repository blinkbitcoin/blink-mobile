import path from 'node:path';
import { renderRefresh } from '../adapters/markdown-refresh.mts';
import { compileFlows } from '../app/compile-flows.mts';
import { type ImportDone, importStories } from '../app/import-stories.mts';
import { readStories, type StoryScenarios } from '../app/read-stories.mts';
import { freshOutcomes, refreshReport, storySnapshots } from '../app/refresh.mts';
import { reportStatus } from '../app/report-status.mts';
import { verifyStories } from '../app/verify-stories.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail, StoryContractError } from '../domain/errors.mts';
import { ALL_FLOWS, REPORT_FILES } from '../domain/flows.mts';
import { LAYOUT } from '../domain/layout.mts';
import { type Changes, diffSnapshots, type StorySnapshot } from '../domain/refresh.mts';
import type { SourceRecord } from '../domain/source.mts';
import { toBytes, toText } from '../domain/text.mts';
import { isEmptyDiff } from '../domain/tree.mts';
import type { CliArgs } from './args.mts';
import { flowEmitter, importDeps, reporters, resolveDeps, verifyDeps } from './compose.mts';
import { configOf, type LoadedConfig } from './config.mts';
import { type Prepared, prepare } from './contract-commands.mts';
import { reportCompile, reportStatusFiles } from './contract-report.mts';
import { llmEnabled } from './llm.mts';
import { classifyCommand } from './llm-classify.mts';
import { proposeSteps } from './llm-commands.mts';
import { reportImport, reportVerify } from './report.mts';
import type { Runtime } from './runtime.mts';

/*
 * `refresh`: what to run when new stories arrive upstream, in one command. Import, verify,
 * classify and compile, report, then refresh.md: what changed since the last import, which
 * reviewed entries went stale, and which new scenarios no rule classifies. With --llm, the
 * classify and step proposers run for the added and changed scenarios only, as proposals for
 * review; nothing is accepted. With no upstream change it writes nothing.
 */

const EVERY_STORY = { area: null, id: null } as const;

/** The stories imported before, or none for a first import. */
const storiesBefore = async (runtime: Runtime, outputDir: string): Promise<StoryScenarios[]> => {
  try {
    return await readStories(verifyDeps(runtime), outputDir);
  } catch (error) {
    if (error instanceof StoryContractError && error.code === 'not-imported') return [];
    throw error;
  }
};

/** The commit imported before, or null. */
const commitBefore = async (runtime: Runtime, outputDir: string): Promise<string | null> => {
  const bytes = await runtime.fs.read(`${outputDir}/${LAYOUT.source}`);
  return bytes === null ? null : (JSON.parse(toText(bytes)) as SourceRecord).sha;
};

type Before = { readonly sha: string | null; readonly stories: readonly StorySnapshot[] };

/** The stories as they were, classified as they were, before the import moves them. */
const snapshotBefore = async (
  runtime: Runtime,
  contract: ContractConfig,
  outputDir: string,
): Promise<Before> => {
  const stories = await storiesBefore(runtime, outputDir);
  const { deps } = await resolveDeps(runtime, contract, { stories });
  return {
    sha: await commitBefore(runtime, outputDir),
    stories: storySnapshots(stories, deps.classify),
  };
};

const importLatest = async (args: CliArgs, runtime: Runtime, loaded: LoadedConfig) => {
  const result = await importStories(importDeps(loaded.config, runtime), {
    outputDir: loaded.outputDir,
    ref: args.ref,
    defaultRef: loaded.config.source.ref,
    check: false,
    skipUnavailable: args.skipUnavailable,
    shotsLimitBytes: loaded.config.shotsLimitBytes,
  });
  reportImport(result, runtime.logger);
  return result.kind === 'skipped' ? null : result;
};

/** Compile every flow and write the reports, as `compile` and `report` do. */
const compileAndReport = async (runtime: Runtime, prepared: Prepared) => {
  const { contract, outcomes, orphans } = prepared;
  const compiled = await compileFlows(
    { fs: runtime.fs, emitter: flowEmitter(contract) },
    outcomes,
    {
      directory: contract.flows,
      scope: ALL_FLOWS,
      check: false,
      strict: false,
      orphans,
    },
  );
  reportCompile(compiled, contract.flows, runtime.logger);
  const reported = await reportStatus({ fs: runtime.fs, reporters: reporters() }, outcomes, {
    directory: contract.reports,
    check: false,
    orphans,
  });
  reportStatusFiles(reported, { directory: contract.reports, check: false }, runtime.logger);
  return reported.report;
};

/** With --llm: the classify and step proposers, for the added and changed scenarios only. */
const proposeFresh = async (
  args: CliArgs,
  runtime: Runtime,
  { prepared, changes }: { readonly prepared: Prepared; readonly changes: Changes },
) => {
  if (!llmEnabled(args, runtime)) return;
  const fresh = { ...prepared, outcomes: freshOutcomes(prepared.outcomes, changes) };
  if (prepared.contract.namespaces !== null) await classifyCommand(args, runtime, fresh);
  await proposeSteps(args, runtime, fresh);
};

const refreshFile = (contract: ContractConfig): string =>
  path.join(contract.reports, REPORT_FILES.refresh);

export const refreshCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  if (args.check || args.area !== null || args.id !== null)
    fail('usage', 'refresh covers every story and writes; --check, --area and --id are not for it');
  const loaded = await configOf(args, runtime);
  const contract =
    loaded.contract ??
    fail('config', `${args.config} has no contract section, which refresh needs`);
  const before = await snapshotBefore(runtime, contract, loaded.outputDir);
  const imported: ImportDone | null = await importLatest(args, runtime, loaded);
  if (imported === null) return;
  reportVerify(
    await verifyStories(verifyDeps(runtime), loaded.outputDir),
    loaded.outputDir,
    runtime.logger,
  );
  const prepared = await prepare(args, runtime, { filter: EVERY_STORY });
  const status = await compileAndReport(runtime, prepared);
  if (isEmptyDiff(imported.diff)) {
    runtime.logger.info(`nothing changed upstream: ${REPORT_FILES.refresh} is left as it was`);
    return;
  }
  const changes = diffSnapshots(
    before.stories,
    storySnapshots(prepared.stories, prepared.deps.classify),
  );
  const report = refreshReport({ from: before.sha, to: imported.sha }, changes, status);
  await runtime.fs.write(refreshFile(contract), toBytes(renderRefresh(report)));
  runtime.logger.info(`wrote ${refreshFile(contract)}`);
  await proposeFresh(args, runtime, { prepared, changes });
};
