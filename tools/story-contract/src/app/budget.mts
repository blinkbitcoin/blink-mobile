import { fail } from '../domain/errors.mts';
import { costOf, type LlmAnswer, type LlmRequest, NO_USAGE } from '../domain/llm.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';

/*
 * The hard ceiling on a run. A pay-per-token provider may not start a request whose worst
 * case (its counted input, plus every output token it is allowed) would take the run past
 * `maxCostUsd`; any provider may not make more than `maxRequests`, so a run stays inside a
 * plan's limits. Cached answers cost nothing and are not counted: the cache sits in front.
 */

export type Ceiling = { readonly maxCostUsd: number; readonly maxRequests: number };

export type Spend = {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export const newSpend = (): Spend => ({ requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 });

export type Budget = { readonly ceiling: Ceiling; readonly spend: Spend };

export const dollars = (value: number): string => `$${value.toFixed(2)}`;

/** The most the request could cost: its input as counted, and all the output it may write. */
export const worstCost = async (proposer: LlmProposer, request: LlmRequest): Promise<number> =>
  costOf(proposer.model, {
    ...NO_USAGE,
    inputTokens: await proposer.countTokens(request),
    outputTokens: request.maxOutputTokens,
  });

const checkCost = async (proposer: LlmProposer, request: LlmRequest, budget: Budget) => {
  const worst = await worstCost(proposer, request);
  const { spend, ceiling } = budget;
  if (spend.costUsd + worst > ceiling.maxCostUsd)
    fail(
      'budget',
      `the next request could cost up to ${dollars(worst)}, past the --max-cost of ${dollars(ceiling.maxCostUsd)} (${dollars(spend.costUsd)} spent)`,
    );
  return worst;
};

const checkRequests = ({ spend, ceiling }: Budget): void => {
  if (spend.requests >= ceiling.maxRequests)
    fail('budget', `${spend.requests} requests made, the --max-requests ceiling`);
};

const record = (billing: string, answer: LlmAnswer, charge: { spend: Spend; worst: number }) => {
  const usage = answer.usage ?? NO_USAGE;
  const { spend } = charge;
  spend.requests += 1;
  spend.inputTokens += usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens;
  spend.outputTokens += usage.outputTokens;
  if (billing === 'pay-per-token')
    spend.costUsd += answer.usage === null ? charge.worst : costOf(answer.model, usage);
};

/** The proposer, stopped by the ceiling before a request would break it; `spend` adds up. */
export const budgetedProposer = (proposer: LlmProposer, budget: Budget): LlmProposer => ({
  name: proposer.name,
  billing: proposer.billing,
  images: proposer.images,
  model: proposer.model,
  available: () => proposer.available(),
  countTokens: (request) => proposer.countTokens(request),
  propose: async (request) => {
    checkRequests(budget);
    const worst =
      proposer.billing === 'pay-per-token' ? await checkCost(proposer, request, budget) : 0;
    const answer = await proposer.propose(request);
    record(proposer.billing, answer, { spend: budget.spend, worst });
    return answer;
  },
});
