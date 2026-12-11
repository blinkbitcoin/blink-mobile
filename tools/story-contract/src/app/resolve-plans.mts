import type { Action, ExecutionPlan } from '../domain/ir.mts';
import { type NoShotRule, noShotRequirements } from '../domain/no-shot-rules.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import { uniqueRequirements } from '../domain/requirements.mts';
import { describePending, type PendingStep, type Resolution } from '../domain/resolution.mts';
import { resolvedStatus, type Status } from '../domain/status.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { SluggedScenario, StoryScenarios } from './read-stories.mts';

/*
 * The core both execution modes share: every scenario through the resolver chain, then its
 * requirements (the steps' or the override's, plus what upstream's no_shots.json says) and
 * its status. Compile-time mode writes the plans as flows; runtime mode runs them.
 */

export type ResolveDeps = {
  readonly resolver: StepResolver;
  /** The platform flows run on, for `platform:` requirements. */
  readonly platform: string;
  readonly noShotRules: readonly NoShotRule[];
};

/** Every flow starts the app from a clean state, unless its plan starts it itself. */
const LAUNCH: Action = { kind: 'launch', clearState: true };

const withLaunch = (actions: readonly Action[]): readonly Action[] =>
  actions[0]?.kind === 'launch' ? actions : [LAUNCH, ...actions];

const pendingStatus = (steps: readonly PendingStep[]): Status => {
  const [first] = steps;
  if (first === undefined) return { kind: 'pending', reason: 'no resolver has a plan for it' };
  const more = steps.length > 1 ? ` (and ${steps.length - 1} more)` : '';
  return { kind: 'pending', reason: `${describePending(first)}${more}` };
};

type Context = { readonly story: StoryScenarios; readonly scenario: SluggedScenario };

const outcomeOf = (
  deps: ResolveDeps,
  context: Context,
  resolution: Resolution,
): ScenarioOutcome => {
  const { entry } = context.story;
  const { scenario } = context;
  const base = {
    storyId: entry.id,
    area: entry.area,
    scenario: scenario.name,
    slug: scenario.slug,
  };
  if (resolution.kind !== 'resolved') {
    const pending = resolution.kind === 'pending' ? resolution.steps : [];
    return { ...base, status: pendingStatus(pending), plan: null, pending, by: null };
  }
  const requirements = uniqueRequirements([
    ...resolution.requirements,
    ...noShotRequirements(entry.noShot, deps.noShotRules),
  ]);
  const plan: ExecutionPlan = {
    ...base,
    scenarioHash: scenario.hash,
    actions: withLaunch(resolution.actions),
    requirements,
  };
  const status = resolvedStatus(requirements, deps.platform);
  return { ...base, status, plan, pending: [], by: resolution.by };
};

export const resolvePlans = (
  deps: ResolveDeps,
  stories: readonly StoryScenarios[],
): Promise<ScenarioOutcome[]> =>
  Promise.all(
    stories.flatMap((story) =>
      story.scenarios.map(async (scenario) => {
        const resolution = await deps.resolver.resolve({
          storyId: story.entry.id,
          slug: scenario.slug,
          scenario,
        });
        return outcomeOf(deps, { story, scenario }, resolution);
      }),
    ),
  );

/** The plans of the scenarios that have one, in order. */
export const plansOf = (outcomes: readonly ScenarioOutcome[]): ExecutionPlan[] =>
  outcomes.flatMap((outcome) => (outcome.plan === null ? [] : [outcome.plan]));
