import { compileFlows } from '../app/compile-flows.mts';
import { readStories, type StoryFilter, selectStories } from '../app/read-stories.mts';
import { reportStatus } from '../app/report-status.mts';
import { resolvePlans } from '../app/resolve-plans.mts';
import { assertDryRun, runRuntime } from '../app/run-runtime.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import type { FlowScope } from '../domain/flows.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import type { CliArgs } from './args.mts';
import { flowEmitter, reporters, resolveDeps, verifyDeps } from './compose.mts';
import { configOf } from './config.mts';
import { reportCompile, reportRuntime, reportStatusFiles } from './contract-report.mts';
import type { Runtime } from './runtime.mts';

type Prepared = {
  readonly contract: ContractConfig;
  readonly outcomes: readonly ScenarioOutcome[];
  readonly scope: FlowScope;
};

const EVERY_STORY: StoryFilter = { area: null, id: null };

/** Config, stories, resolver chain, then every selected scenario resolved: what all three share. */
const prepare = async (args: CliArgs, runtime: Runtime, filter: StoryFilter): Promise<Prepared> => {
  const loaded = await configOf(args, runtime);
  const contract =
    loaded.contract ??
    fail('config', `${args.config} has no contract section, which ${args.command} needs`);
  const stories = await readStories(verifyDeps(runtime), loaded.outputDir);
  const deps = await resolveDeps(runtime, contract, stories);
  const { stories: selected, scope } = selectStories(stories, filter);
  return { contract, outcomes: await resolvePlans(deps, selected), scope };
};

const compileCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  const { contract, outcomes, scope } = await prepare(args, runtime, args);
  const result = await compileFlows({ fs: runtime.fs, emitter: flowEmitter(contract) }, outcomes, {
    directory: contract.flows,
    scope,
    check: args.check,
    strict: args.strict,
  });
  reportCompile(result, contract.flows, runtime.logger);
};

const reportCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  if (args.area !== null || args.id !== null)
    fail('usage', 'report covers every story; --area and --id are for compile and run');
  const { contract, outcomes } = await prepare(args, runtime, EVERY_STORY);
  const result = await reportStatus({ fs: runtime.fs, reporters: reporters() }, outcomes, {
    directory: contract.reports,
    check: args.check,
  });
  reportStatusFiles(result, { directory: contract.reports, check: args.check }, runtime.logger);
};

const runCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  if (!args.runtime)
    fail(
      'unsupported',
      'run without --runtime executes the committed flows, which comes with the runner',
    );
  assertDryRun(args.dryRun);
  const { contract, outcomes } = await prepare(args, runtime, args);
  const result = await runRuntime({ fs: runtime.fs, emitter: flowEmitter(contract) }, outcomes);
  reportRuntime(result, outcomes, runtime.logger);
};

export const CONTRACT_COMMANDS = {
  compile: compileCommand,
  report: reportCommand,
  run: runCommand,
} as const;
