import { costOf, NO_USAGE } from '../domain/llm.mts';
import type { ProposalBatch } from '../domain/proposal-batches.mts';
import { worstCost } from './budget.mts';
import { cacheKey } from './cached-proposer.mts';
import { type ProposeDeps, type ProposeWorkspace, requestFor } from './propose-steps.mts';

/*
 * A dry run's plan: per batch, what would be sent (patterns, steps, screenshots), its input
 * tokens (counted by a provider that can count, estimated otherwise), whether the answer is
 * cached already, and, for a pay-per-token provider, what it should cost and could at most.
 */

/** A guess at the output a pattern takes, thinking included; for the estimate alone. */
export const OUTPUT_TOKENS_PER_PATTERN = 1_500;

export type BatchEstimate = {
  readonly batch: string;
  readonly patterns: number;
  readonly steps: number;
  readonly images: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cached: boolean;
  /** Pay-per-token only: the expected and the worst-case cost in US dollars. */
  readonly costUsd: number | null;
  readonly worstCostUsd: number | null;
};

const costs = async (
  deps: ProposeDeps,
  tokens: { input: number; output: number },
  request: Parameters<typeof worstCost>[1],
) => {
  if (deps.proposer.billing !== 'pay-per-token') return { costUsd: null, worstCostUsd: null };
  return {
    costUsd: costOf(deps.proposer.model, {
      ...NO_USAGE,
      inputTokens: tokens.input,
      outputTokens: tokens.output,
    }),
    worstCostUsd: await worstCost(deps.proposer, request),
  };
};

const estimate = async (
  deps: ProposeDeps,
  ws: ProposeWorkspace & { readonly cacheDir: string },
  batch: ProposalBatch,
): Promise<BatchEstimate> => {
  const request = await requestFor(deps, ws, batch);
  const cached =
    (await deps.fs.read(`${ws.cacheDir}/${cacheKey(deps.proposer, request)}.json`)) !== null;
  const input = await deps.proposer.countTokens(request);
  const output = batch.patterns.length * OUTPUT_TOKENS_PER_PATTERN;
  return {
    batch: batch.name,
    patterns: batch.patterns.length,
    steps: batch.patterns.reduce((sum, item) => sum + item.count, 0),
    images: request.images.length,
    inputTokens: input,
    outputTokens: output,
    cached,
    ...(await costs(deps, { input, output }, request)),
  };
};

export const estimateProposals = async (
  deps: ProposeDeps,
  ws: ProposeWorkspace & { readonly cacheDir: string },
  batches: readonly ProposalBatch[],
): Promise<BatchEstimate[]> => {
  const estimates: BatchEstimate[] = [];
  for (const batch of batches) estimates.push(await estimate(deps, ws, batch));
  return estimates;
};
