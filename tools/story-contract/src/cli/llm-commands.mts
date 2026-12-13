import path from 'node:path';
import { acceptProposal } from '../app/accept-proposal.mts';
import { newSpend } from '../app/budget.mts';
import { estimateProposals } from '../app/estimate-proposals.mts';
import { llmStepResolver } from '../app/llm-step-resolver.mts';
import { declinedPending, planProposals, runProposals } from '../app/propose-steps.mts';
import { fail } from '../domain/errors.mts';
import type { CliArgs } from './args.mts';
import { configOf } from './config.mts';
import {
  compileCommand,
  type LlmSlot,
  type Prepared,
  prepare,
  runCommand,
} from './contract-commands.mts';
import { assertLlm, chooseProvider, DEFAULTS, guarded, llmEnabled } from './llm.mts';
import { classifyCommand } from './llm-classify.mts';
import { reportDeclined, reportEstimates, reportProposals, reportSpend } from './llm-report.mts';
import { loadLibrary, proposeDeps, proposeWorkspace } from './llm-workspace.mts';
import type { Runtime } from './runtime.mts';
import { loadDeclined } from './step-library.mts';

/*
 * The commands that ask an LLM, each only with --llm (or STORY_CONTRACT_LLM=1): `propose`,
 * and `run --runtime` with the chain's LLM slot; and `accept`, which asks nothing and moves a
 * reviewed proposal into the library.
 */

const proposeCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  assertLlm(args, runtime);
  const prepared = await prepare(args, runtime, { filter: args });
  if (args.mode === 'classify') return classifyCommand(args, runtime, prepared);
  return proposeSteps(args, runtime, prepared);
};

/** Step definitions and overrides for the prepared variants' pending patterns, for review. */
export const proposeSteps = async (
  args: CliArgs,
  runtime: Runtime,
  prepared: Prepared,
): Promise<void> => {
  const declined = await loadDeclined(runtime, prepared.contract.declinedPatterns);
  const batches = planProposals(prepared.outcomes, {
    area: null,
    top: args.top ?? DEFAULTS.top,
    order: args.order,
    declined: new Set(declined.keys()),
  });
  reportDeclined(declinedPending(prepared.outcomes, new Set(declined.keys())), runtime.logger);
  if (batches.length === 0) {
    runtime.logger.info('nothing pending to propose for');
    return;
  }
  const { contract } = prepared;
  const provider = await chooseProvider(args, runtime, contract);
  const spend = newSpend();
  const library = await loadLibrary(runtime, contract);
  const deps = proposeDeps(runtime, guarded(provider, { runtime, contract, args }, spend), library);
  const workspace = await proposeWorkspace(runtime, library, prepared);
  if (args.dryRun) {
    const estimates = await estimateProposals(
      deps,
      { ...workspace, cacheDir: contract.llmCache },
      batches,
    );
    reportEstimates(estimates, { provider, args }, runtime.logger);
    return;
  }
  reportProposals(await runProposals(deps, workspace, batches), runtime.logger);
  reportSpend(spend, provider, runtime.logger);
};

/** The LLM slot of runtime mode, when --llm asks for it. */
const runtimeLlm = (args: CliArgs, runtime: Runtime): LlmSlot | undefined =>
  llmEnabled(args, runtime)
    ? async (contract) => {
        const provider = await chooseProvider(args, runtime, contract);
        const library = await loadLibrary(runtime, contract);
        return llmStepResolver({
          proposer: guarded(provider, { runtime, contract, args }, newSpend()),
          context: library.context,
          catalog: library.catalog,
        });
      }
    : undefined;

/** Runs the consumer's formatter over the modules moved in; a failure is a warning. */
const formatFiles = async (
  runtime: Runtime,
  formatter: { readonly command: readonly string[] | null; readonly cwd: string },
  files: readonly string[],
) => {
  const [program, ...args] = formatter.command ?? [];
  const modules = files.filter((file) => file.endsWith('.mts'));
  if (program === undefined || modules.length === 0) return;
  const result = await runtime.runner.run(program, [...args, ...modules], { cwd: formatter.cwd });
  if (result.code !== 0)
    runtime.logger.warn(
      `${program} exited with ${result.code}: format ${modules.join(', ')} yourself`,
    );
};

/** The operand is relative to where the command was typed (pnpm's INIT_CWD), not --dir. */
const acceptCommand = async (args: CliArgs, runtime: Runtime): Promise<void> => {
  const target =
    args.target ?? fail('usage', 'accept takes the proposal file: story-contract accept <file>');
  const { contract, base } = await configOf(args, runtime);
  const dirs =
    contract ?? fail('config', `${args.config} has no contract section, which accept needs`);
  const file = path.resolve(runtime.env.INIT_CWD ?? runtime.cwd, target);
  const moved = await acceptProposal(
    runtime.fs,
    { ...dirs, namespaces: dirs.namespaces?.overrides ?? null },
    file,
  );
  for (const destination of moved) runtime.logger.info(`accepted: ${destination}`);
  await formatFiles(runtime, { command: dirs.format, cwd: base }, moved);
  await compileCommand({ ...args, area: null, id: null, check: false, strict: false }, runtime);
};

export const LLM_COMMANDS = {
  propose: proposeCommand,
  accept: acceptCommand,
  run: runCommand(runtimeLlm),
} as const;
