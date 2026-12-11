import type { Resolution } from '../domain/resolution.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';

/**
 * The resolvers in order: a reviewed override first, then the step library, then (from a
 * later phase, behind a flag) the LLM resolver. The first plan wins, and a stale override
 * stops the chain (the scenario needs review); with neither, the first resolver's pending
 * steps are the answer.
 */
export type ResolverChain = {
  readonly override: StepResolver;
  readonly library: StepResolver;
  /** Reserved for the LLM resolver (phase 6); compiling never sets it. */
  readonly llm?: StepResolver;
};

const NOTHING: Resolution = { kind: 'pending', steps: [] };

const firstPlan = async (
  order: readonly StepResolver[],
  input: ScenarioInput,
): Promise<Resolution> => {
  const answers: Resolution[] = [];
  for (const resolver of order) {
    const resolution = await resolver.resolve(input);
    if (resolution.kind === 'resolved' || resolution.kind === 'stale') return resolution;
    answers.push(resolution);
  }
  return answers.find((answer) => answer.kind === 'pending') ?? NOTHING;
};

export const chainResolver = ({ override, library, llm }: ResolverChain): StepResolver => {
  const order = llm === undefined ? [override, library] : [override, library, llm];
  return { resolve: (input) => firstPlan(order, input) };
};
