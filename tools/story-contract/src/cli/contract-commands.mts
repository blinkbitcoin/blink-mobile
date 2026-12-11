import { compileFlows } from '../app/compile-flows.mts';
import {
  readStories,
  type StoryFilter,
  type StoryScenarios,
  selectStories,
} from '../app/read-stories.mts';
import { reportStatus } from '../app/report-status.mts';
import { type ResolveDeps, resolvePlans } from '../app/resolve-plans.mts';
import { assertDryRun, runRuntime } from '../app/run-runtime.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import type { FlowScope } from '../domain/flows.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import type { Orphan } from '../domain/review.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { CliArgs } from './args.mts';
import { flowEmitter, reporters, resolveDeps, verifyDeps } from './compose.mts';
import { configOf } from './config.mts';
import { reportCompile, reportRuntime, reportStatusFiles } from './contract-report.mts';
import type { Runtime } from './runtime.mts';

export type Prepared = {
  readonly contract: ContractConfig;
  readonly outputDir: string;
  readonly stories: readonly StoryScenarios[];
  /** One per variant: a scenario in one of its namespaces. */
  readonly outcomes: readonly ScenarioOutcome[];
  readonly scope: FlowScope;
  /** The resolve deps the outcomes came from, the classifier among them. */
  readonly deps: ResolveDeps;
  /** Reviewed entries for no scenario: listed in the reports, never fatal. */
  readonly orphans: readonly Orphan[];
};

/** Builds the LLM slot's resolver once the contract is known; compile never passes one. */
export type LlmSlot = (contract: ContractConfig) => Promise<StepResolver>;

const EVERY_STORY: StoryFilter = { area: null, id: null };

/** Config, stories, resolver chain, then every selected scenario resolved: what all share. */
export const prepare = async (
  args: CliArgs,
  runtime: Runtime,
  options: { readonly filter: StoryFilter; readonly llm?: LlmSlot },
): Promise<Prepared> => {
  const loaded = await configOf(args, runtime);
  const contract =
    loaded.contract ??
    fail('config', `${args.config} has no contract section, which ${args.command} needs`);
  const stories = await readStories(verifyDeps(runtime), loaded.outputDir);
  const llm = options.llm === undefined ? undefined : await options.llm(contract);
  const { deps, orphans } = await resolveDeps(runtime, contract, {
    stories,
    ...(llm === undefined ? {} : { llm }),
  });
  const { stories: selected, scope } = selectStories(stories, options.filter);
  const outcomes = await resolvePlans(deps, selected);
  return {
    contract,
    outputDir: loaded.outputDir,
    stories: selected,
    outcomes,
    scope,
    deps,
    orphans,
  };
};

export const compileCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  if (args.llm) fail('usage', 'compile never asks the LLM: drop --llm (run --runtime takes it)');
  const { contract, outcomes, scope, orphans } = await prepare(args, runtime, { filter: args });
  const result = await compileFlows({ fs: runtime.fs, emitter: flowEmitter(contract) }, outcomes, {
    directory: contract.flows,
    scope,
    check: args.check,
    strict: args.strict,
    orphans,
  });
  reportCompile(result, contract.flows, runtime.logger);
};

const reportCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  if (args.area !== null || args.id !== null)
    fail('usage', 'report covers every story; --area and --id are for compile and run');
  const { contract, outcomes, orphans } = await prepare(args, runtime, { filter: EVERY_STORY });
  const result = await reportStatus({ fs: runtime.fs, reporters: reporters() }, outcomes, {
    directory: contract.reports,
    check: args.check,
    orphans,
  });
  reportStatusFiles(result, { directory: contract.reports, check: args.check }, runtime.logger);
};

/**
 * Runtime mode. With --llm, the chain's LLM slot plans what the library leaves pending; its
 * plans are used for this run alone, never written.
 */
export const runCommand =
  (llmSlot: (args: CliArgs, runtime: Runtime) => LlmSlot | undefined) =>
  async (args: CliArgs, runtime: Runtime): Promise<void> => {
    if (!args.runtime)
      fail(
        'unsupported',
        'run without --runtime executes the committed flows, which comes with the runner',
      );
    assertDryRun(args.dryRun);
    const llm = llmSlot(args, runtime);
    const { contract, outcomes } = await prepare(args, runtime, { filter: args, llm });
    const result = await runRuntime({ fs: runtime.fs, emitter: flowEmitter(contract) }, outcomes);
    reportRuntime(result, outcomes, runtime.logger);
  };

export const CONTRACT_COMMANDS = {
  compile: compileCommand,
  report: reportCommand,
} as const;
