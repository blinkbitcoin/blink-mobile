import { dollars, type Spend } from '../app/budget.mts';
import type { BatchEstimate } from '../app/estimate-proposals.mts';
import type { ProposeResult } from '../app/propose-steps.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { Logger } from '../ports/logger.mts';
import type { CliArgs } from './args.mts';
import { DEFAULTS } from './llm.mts';

/** What propose says: the batch plan of a dry run, the batches written, and what they took. */

const tokens = (count: number): string => count.toLocaleString('en-US');

const sum = (estimates: readonly BatchEstimate[], pick: (item: BatchEstimate) => number) =>
  estimates.reduce((total, item) => total + pick(item), 0);

const estimateLine = (item: BatchEstimate): string => {
  const cost =
    item.costUsd === null
      ? ''
      : `, about ${dollars(item.costUsd)} (at most ${dollars(item.worstCostUsd ?? 0)})`;
  const cached = item.cached ? ' (cached: free)' : '';
  return `  ${item.batch}: ${item.patterns} patterns (${item.steps} steps), ${item.images} screenshots, ~${tokens(item.inputTokens)} input and ~${tokens(item.outputTokens)} output tokens${cost}${cached}`;
};

const costLine = (fresh: readonly BatchEstimate[], provider: LlmProposer, args: CliArgs) => {
  if (provider.billing === 'subscription')
    return `${provider.name} is a subscription: no per-token cost; --max-requests is ${args.maxRequests ?? DEFAULTS.maxRequests}`;
  return `estimated cost ${dollars(sum(fresh, (item) => Number(item.costUsd)))}, at most ${dollars(sum(fresh, (item) => Number(item.worstCostUsd)))}; --max-cost is ${dollars(args.maxCost ?? DEFAULTS.maxCostUsd)}`;
};

export const reportEstimates = (
  estimates: readonly BatchEstimate[],
  { provider, args }: { readonly provider: LlmProposer; readonly args: CliArgs },
  logger: Logger,
): void => {
  const fresh = estimates.filter((item) => !item.cached);
  logger.info(`dry run: ${estimates.length} batches, nothing sent`);
  for (const item of estimates) logger.info(estimateLine(item));
  if (!provider.images)
    logger.info(`${provider.name} takes no screenshots: every batch goes as text alone`);
  logger.info(
    `${fresh.length} requests (${estimates.length - fresh.length} cached), ~${tokens(sum(fresh, (item) => item.inputTokens))} input and ~${tokens(sum(fresh, (item) => item.outputTokens))} output tokens (output estimated)`,
  );
  logger.info(costLine(fresh, provider, args));
};

export const reportProposals = (result: ProposeResult, logger: Logger): void => {
  for (const batch of result.batches)
    logger.info(
      `${batch.batch}: ${batch.steps} steps and ${batch.overrides} overrides valid, ${batch.rejected} rejected${batch.files.map((file) => `\n  ${file}`).join('')}`,
    );
  const valid = result.batches.reduce((total, batch) => total + batch.steps + batch.overrides, 0);
  if (result.stopped !== null) logger.warn(`stopped: ${result.stopped}`);
  logger.info(
    `${valid} proposals to review; nothing was applied. Accept one with: story-contract accept <file>`,
  );
};

export const reportSpend = (spend: Spend, provider: LlmProposer, logger: Logger): void => {
  const cost = provider.billing === 'pay-per-token' ? `, ${dollars(spend.costUsd)}` : '';
  logger.info(
    `${provider.name}: ${spend.requests} requests, ${tokens(spend.inputTokens)} input and ${tokens(spend.outputTokens)} output tokens${cost}`,
  );
};

/** How many pending patterns propose left out as declined, and the declined ones gone since. */
export const reportDeclined = (
  { skipped, gone }: { readonly skipped: number; readonly gone: readonly string[] },
  logger: Logger,
): void => {
  if (skipped > 0) logger.info(`left out ${skipped} declined patterns (contract.declinedPatterns)`);
  for (const pattern of gone)
    logger.warn(`declined pattern no longer pending, its entry can go: ${pattern}`);
};
