import type { Classification, ScenarioFacts } from '../domain/classify.mts';
import { flowName } from '../domain/flows.mts';
import type { Action, ExecutionPlan } from '../domain/ir.mts';
import { type NoShotRule, noShotRequirements } from '../domain/no-shot-rules.mts';
import type { ScenarioOutcome } from '../domain/report.mts';
import { uniqueRequirements } from '../domain/requirements.mts';
import { describePending, type PendingStep, type Resolution } from '../domain/resolution.mts';
import { resolvedStatus, type Status } from '../domain/status.mts';
import { effectiveKeywords } from '../domain/step-definition.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { SluggedScenario, StoryScenarios } from './read-stories.mts';

/*
 * The core both execution modes share: every scenario classified into its namespace, then
 * through the resolver chain, then its requirements (the steps' or the override's, plus what upstream's no_shots.json says) and
 * its status. Compile-time mode writes the plans as flows; runtime mode runs them.
 */

export type ResolveDeps = {
  readonly resolver: StepResolver;
  /** The platform flows run on, for `platform:` requirements. */
  readonly platform: string;
  readonly noShotRules: readonly NoShotRule[];
  /** The namespace of a scenario (`classify.mts`); always none for a consumer without. */
  readonly classify: (facts: ScenarioFacts) => Classification;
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

type Context = {
  readonly story: StoryScenarios;
  readonly scenario: SluggedScenario;
  readonly classification: Classification;
};

const outcomeOf = (
  deps: ResolveDeps,
  context: Context,
  resolution: Resolution,
): ScenarioOutcome => {
  const { entry } = context.story;
  const { scenario, classification } = context;
  const base = {
    storyId: entry.id,
    area: entry.area,
    namespace: classification.namespace,
    scenario: scenario.name,
    slug: scenario.slug,
  };
  const classified = { ...base, classifiedBy: classification.by };
  if (resolution.kind !== 'resolved') {
    const pending = resolution.kind === 'pending' ? resolution.steps : [];
    return { ...classified, status: pendingStatus(pending), plan: null, pending, by: null };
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
  return { ...classified, status, plan, pending: [], by: resolution.by };
};

/** What a namespace rule or reviewer reads a scenario by. */
export const factsOf = (story: StoryScenarios, scenario: SluggedScenario): ScenarioFacts => {
  const keywords = effectiveKeywords(scenario.steps);
  return {
    key: flowName(story.entry.id, scenario.slug),
    hash: scenario.hash,
    area: story.entry.area,
    tags: story.tags,
    feature: story.feature,
    scenario: scenario.name,
    givens: scenario.steps
      .filter((_, index) => keywords[index] === 'Given')
      .map((step) => step.text),
  };
};

const resolveOne = async (deps: ResolveDeps, story: StoryScenarios, scenario: SluggedScenario) => {
  const classification = deps.classify(factsOf(story, scenario));
  const resolution = await deps.resolver.resolve({
    storyId: story.entry.id,
    slug: scenario.slug,
    namespace: classification.namespace,
    scenario,
  });
  return outcomeOf(deps, { story, scenario, classification }, resolution);
};

export const resolvePlans = (
  deps: ResolveDeps,
  stories: readonly StoryScenarios[],
): Promise<ScenarioOutcome[]> =>
  Promise.all(
    stories.flatMap((story) =>
      story.scenarios.map((scenario) => resolveOne(deps, story, scenario)),
    ),
  );

/** The plans of the scenarios that have one, in order. */
export const plansOf = (outcomes: readonly ScenarioOutcome[]): ExecutionPlan[] =>
  outcomes.flatMap((outcome) => (outcome.plan === null ? [] : [outcome.plan]));
