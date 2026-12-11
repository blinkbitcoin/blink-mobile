import { StoryContractError } from '../domain/errors.mts';
import { flowName } from '../domain/flows.mts';
import { PROPOSAL_SCHEMA, parseProposalOutput } from '../domain/proposal.mts';
import { ABSTAIN, type Resolution } from '../domain/resolution.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { checkOverrides } from './check-overrides.mts';

/*
 * The resolver for the chain's LLM slot, in runtime mode only and only with --llm: a scenario
 * the step library leaves pending is sent on its own, and a plan the model proposes for it is
 * used for this run, checked as an override is (the scenario's hash, the app's strings) but
 * not reviewed, and never written. When the ceiling is reached, the provider fails or the
 * answer does not check out, it abstains and the scenario stays pending.
 */

export type LlmResolverDeps = {
  /** The provider, behind the answer cache and the ceiling. */
  readonly proposer: LlmProposer;
  readonly context: string;
  readonly catalog: StringCatalog;
};

export const SCENARIO_OUTPUT_TOKENS = 8_000;

const ABSTAINS: ReadonlySet<string> = new Set(['budget', 'llm', 'invalid-proposal']);

const scenarioPrompt = ({ storyId, slug, scenario }: ScenarioInput): string =>
  [
    `# Scenario ${flowName(storyId, slug)}`,
    '',
    'No step definition resolves this scenario yet. Propose an override for it alone, with exactly this key as its scenario, and no steps.',
    '',
    '```gherkin',
    `Scenario: ${scenario.name}`,
    ...scenario.steps.map((step) => `  ${step.keyword} ${step.text}`),
    '```',
    '',
    'No screenshots are attached.',
  ].join('\n');

const plan = async (deps: LlmResolverDeps, input: ScenarioInput): Promise<Resolution> => {
  const answer = await deps.proposer.propose({
    context: deps.context,
    prompt: scenarioPrompt(input),
    images: [],
    schema: PROPOSAL_SCHEMA,
    maxOutputTokens: SCENARIO_OUTPUT_TOKENS,
  });
  const key = flowName(input.storyId, input.slug);
  const { valid } = checkOverrides(
    {
      scenarios: new Map([[key, input.scenario.hash]]),
      existing: new Set(),
      catalog: deps.catalog,
    },
    parseProposalOutput(answer.output).overrides,
  );
  const [override] = valid;
  if (override === undefined) return ABSTAIN;
  return {
    kind: 'resolved',
    actions: override.actions,
    requirements: override.requirements,
    by: `llm ${deps.proposer.name} (unreviewed)`,
  };
};

const attempt = async (deps: LlmResolverDeps, input: ScenarioInput): Promise<Resolution> => {
  try {
    return await plan(deps, input);
  } catch (error) {
    if (error instanceof StoryContractError && ABSTAINS.has(error.code)) return ABSTAIN;
    throw error;
  }
};

/**
 * Scenarios are resolved all at once, so requests are queued: one at a time, which keeps a
 * provider's rate limits and lets the ceiling see every request before the next.
 */
export const llmStepResolver = (deps: LlmResolverDeps): StepResolver => {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    resolve: (input) => {
      const next = queue.then(() => attempt(deps, input));
      queue = next.catch(() => undefined);
      return next;
    },
  };
};
