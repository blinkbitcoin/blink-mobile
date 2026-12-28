// The plans story-contract compiles each story to, and what the app's configuration says
// about fixtures: the same input the Maestro output is written from.
import { parseCliArgs } from '../../../node_modules/@blinkbitcoin/story-contract/dist/cli/args.mjs';
import {
  type Prepared,
  prepare,
} from '../../../node_modules/@blinkbitcoin/story-contract/dist/cli/contract-commands.mjs';
import { nodeRuntime } from '../../../node_modules/@blinkbitcoin/story-contract/dist/cli/runtime.mjs';
import type { ExecutionPlan } from '../../../node_modules/@blinkbitcoin/story-contract/dist/domain/ir.mjs';
import {
  resolvedStatus,
  type Status,
} from '../../../node_modules/@blinkbitcoin/story-contract/dist/domain/status.mjs';

/**
 * A story's plan, and what story-contract makes of its needs (a physical phone's camera, an
 * outside service) against what the configuration says the setup has (`contract.available`)
 * and what this adapter has besides: `ready`, `device-only`, or `blocked` with what it lacks.
 */
export type Plan = ExecutionPlan & { readonly status: Status };

export type Plans = {
  plans: Plan[];
  /** The scenarios with no plan yet, by story: the step library cannot say what they do. */
  pending: string[];
  /** Each fixture's Maestro flow (`contract.fixtureFlows`). */
  fixtureFlows: Readonly<Record<string, string>>;
};

/** Where the app's configuration lives. */
export const CONFIG = 'user-stories/story-contract.config.mts';

/**
 * `alsoHas` is what this adapter has that the setup the Maestro flows run on does not (a
 * release build of the app): story-contract's own rule for a plan's status, with those added
 * to `contract.available`. The phone a story is about (`platform:ios`) holds none back: this
 * adapter runs as either. The configuration and the flows' own status stay as they are.
 */
export const plansOf = (
  { outcomes, contract }: Pick<Prepared, 'outcomes' | 'contract'>,
  alsoHas: readonly string[],
): Plans => {
  const available = new Set([...contract.available, ...alsoHas]);
  return {
    plans: outcomes.flatMap(({ plan }) =>
      plan === null
        ? []
        : [
            {
              ...plan,
              status: resolvedStatus(
                plan.requirements.filter(({ kind }) => !kind.startsWith('platform:')),
                contract.platform,
                available,
              ),
            },
          ],
    ),
    pending: outcomes
      .filter(({ plan }) => plan === null)
      .map(({ storyId, scenario }) => `${storyId}: ${scenario}`),
    fixtureFlows: contract.fixtureFlows,
  };
};

/** The plans of the app's own stories. */
export const readPlans = async (alsoHas: readonly string[]): Promise<Plans> => {
  const args = parseCliArgs(['compile', '--config', CONFIG]);
  return plansOf(await prepare(args, nodeRuntime(), { filter: { area: null, id: null } }), alsoHas);
};
