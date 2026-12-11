import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anthropicApiProposer, anthropicSdkClient } from '../adapters/anthropic-api-proposer.mts';
import { cliLlmProposer } from '../adapters/cli-llm-proposer.mts';
import { CLI_PROVIDERS } from '../adapters/cli-llm-providers.mts';
import { budgetedProposer, type Spend } from '../app/budget.mts';
import { cachedProposer } from '../app/cached-proposer.mts';
import { AUTO, detectionLines, selectProvider } from '../app/select-provider.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { CliArgs } from './args.mts';
import type { Runtime } from './runtime.mts';

/*
 * The LLM side of the composition: whether it is on (off unless --llm or STORY_CONTRACT_LLM=1),
 * the providers in the consumer's order with the API last, the one chosen, and that one
 * behind the ceiling and the answer cache.
 */

/** The library's own directory, for the DSL reference and its TypeScript. */
export const LIBRARY_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

export const DEFAULTS = { top: 20, maxCostUsd: 2, maxRequests: 10 } as const;

export const llmEnabled = (args: CliArgs, runtime: Runtime): boolean =>
  args.llm || runtime.env.STORY_CONTRACT_LLM === '1';

export const assertLlm = (args: CliArgs, runtime: Runtime): void => {
  if (!llmEnabled(args, runtime))
    fail(
      'usage',
      `${args.command} asks an LLM, which is off by default: pass --llm (or set STORY_CONTRACT_LLM=1)`,
    );
};

/** Every provider: the subscription CLIs in the configured order, then the pay-per-token API. */
export const providers = (runtime: Runtime, order: readonly string[]): LlmProposer[] => {
  const options = { runner: runtime.runner, fs: runtime.fs, home: runtime.home };
  const clis = order.map((name) => {
    const spec =
      CLI_PROVIDERS.find((item) => item.name === name) ??
      fail('config', `contract.llmProviders: no provider "${name}"`);
    return cliLlmProposer(spec, options);
  });
  const api = anthropicApiProposer({
    fs: runtime.fs,
    hasKey: (runtime.env.ANTHROPIC_API_KEY ?? '') !== '',
    client: anthropicSdkClient,
  });
  return [...clis, api];
};

const PAY_PER_TOKEN =
  'anthropic-api bills every token to ANTHROPIC_API_KEY (pay-per-token), not a subscription: --max-cost caps the run';

/** The provider `--provider` names (auto by default), the detection logged, the API loudly. */
export const chooseProvider = async (
  args: CliArgs,
  runtime: Runtime,
  contract: ContractConfig,
): Promise<LlmProposer> => {
  const choice = await selectProvider(
    providers(runtime, contract.llmProviders),
    args.provider ?? AUTO,
  );
  for (const line of detectionLines(choice)) runtime.logger.info(line);
  if (choice.proposer.billing === 'pay-per-token') runtime.logger.warn(PAY_PER_TOKEN);
  return choice.proposer;
};

/** The provider behind the ceiling, and the cache in front of both, so a re-run is free. */
export const guarded = (
  proposer: LlmProposer,
  context: { readonly runtime: Runtime; readonly contract: ContractConfig; readonly args: CliArgs },
  spend: Spend,
): LlmProposer => {
  const { runtime, contract, args } = context;
  const ceiling = {
    maxCostUsd: args.maxCost ?? DEFAULTS.maxCostUsd,
    maxRequests: args.maxRequests ?? DEFAULTS.maxRequests,
  };
  return cachedProposer(budgetedProposer(proposer, { ceiling, spend }), {
    fs: runtime.fs,
    directory: contract.llmCache,
  });
};
