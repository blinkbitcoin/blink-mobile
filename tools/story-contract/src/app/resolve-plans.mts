import { type Classification, type ScenarioFacts, variantNamespaces } from '../domain/classify.mts';
import { flowName } from '../domain/flows.mts';
import type { Action, ExecutionPlan } from '../domain/ir.mts';
import type { Variant } from '../domain/namespaces.mts';
import { type NoShotRule, noShotRequirements } from '../domain/no-shot-rules.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import { uniqueRequirements } from '../domain/requirements.mts';
import { describePending, type PendingStep, type Resolution } from '../domain/resolution.mts';
import { type Stale, staleReason } from '../domain/review.mts';
import { withSetup } from '../domain/setup.mts';
import { resolvedStatus, type Status } from '../domain/status.mts';
import { effectiveKeywords } from '../domain/step-definition.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { SluggedScenario, StoryScenarios } from './read-stories.mts';

/*
 * The core both execution modes share: every scenario classified into its namespaces, then
 * one variant per namespace, each through the resolver chain in its namespace, then its
 * requirements (the steps' or the override's, the namespace's, and what upstream's
 * no_shots.json says) and its status. A stale reviewed entry holds every variant for review.
 * Compile-time mode writes the plans as flows; runtime mode runs them.
 */

export type ResolveDeps = {
  /**
   * Why a scenario breaks the consumer's rules for stories, or null (`background.mts`, and
   * `classify.mts` for a scenario nothing classifies).
   */
  readonly invalid: (scenario: SluggedScenario, classification: Classification) => string | null;
  readonly resolver: StepResolver;
  /** The platform flows run on, for `platform:` requirements. */
  readonly platform: string;
  /** The backends and credentials the setup has (`contract.available`). */
  readonly available?: ReadonlySet<string>;
  readonly noShotRules: readonly NoShotRule[];
  /** The namespaces of a scenario (`classify.mts`); always none for a consumer without. */
  readonly classify: (facts: ScenarioFacts) => Classification;
  /** What a variant in a namespace needs and starts in (`namespaces.mts`). */
  readonly variant: (namespace: string | null) => Variant;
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
  readonly variant: Variant;
};

/** What the variant's plan and outcome share. */
const baseOf = ({ story, scenario, variant }: Context) => ({
  storyId: story.entry.id,
  area: story.entry.area,
  namespace: variant.namespace,
  scenario: scenario.name,
  slug: scenario.slug,
  fixture: variant.fixture,
});

const heldForReview = (context: Context, stale: Stale): ScenarioOutcome => ({
  ...baseOf(context),
  classifiedBy: context.classification.by,
  status: { kind: 'needs-review', reason: staleReason(stale) },
  plan: null,
  pending: [],
  by: null,
  stale,
});

const outcomeOf = (
  deps: ResolveDeps,
  context: Context,
  resolution: Resolution,
): ScenarioOutcome => {
  if (resolution.kind === 'stale') return heldForReview(context, resolution.stale);
  const base = { ...baseOf(context), classifiedBy: context.classification.by, stale: null };
  if (resolution.kind !== 'resolved') {
    const pending = resolution.kind === 'pending' ? resolution.steps : [];
    return { ...base, status: pendingStatus(pending), plan: null, pending, by: null };
  }
  const requirements = uniqueRequirements([
    ...resolution.requirements,
    ...context.variant.requirements,
    ...noShotRequirements(context.story.entry.noShot, deps.noShotRules),
  ]);
  const plan: ExecutionPlan = {
    ...baseOf(context),
    scenarioHash: context.scenario.hash,
    actions: withSetup(withLaunch(resolution.actions), context.variant.fixture),
    requirements,
  };
  const status = resolvedStatus(requirements, deps.platform, deps.available);
  return { ...base, status, plan, pending: [], by: resolution.by };
};

/** What a namespace rule or reviewer reads a scenario by. */
export const factsOf = (story: StoryScenarios, scenario: SluggedScenario): ScenarioFacts => {
  const keywords = effectiveKeywords(scenario.steps);
  return {
    key: flowName(story.entry.id, scenario.slug),
    hash: scenario.hash,
    area: story.entry.area,
    tags: [...story.tags, ...(scenario.tags ?? [])],
    feature: story.feature,
    scenario: scenario.name,
    givens: scenario.steps
      .filter((_, index) => keywords[index] === 'Given')
      .map((step) => step.text),
  };
};

/** A scenario that breaks the consumer's rules for stories: no plan, the reason said. */
const invalidOutcome = (context: Context, reason: string): ScenarioOutcome => ({
  ...baseOf(context),
  classifiedBy: context.classification.by,
  status: { kind: 'invalid', reason },
  plan: null,
  pending: [],
  by: null,
  stale: null,
});

const resolveVariant = async (deps: ResolveDeps, context: Context): Promise<ScenarioOutcome> => {
  const invalid = deps.invalid(context.scenario, context.classification);
  if (invalid !== null) return invalidOutcome(context, invalid);
  const { stale } = context.classification;
  if (stale !== null) return heldForReview(context, stale);
  const resolution = await deps.resolver.resolve({
    storyId: context.story.entry.id,
    slug: context.scenario.slug,
    namespace: context.variant.namespace,
    scenario: context.scenario,
  });
  return outcomeOf(deps, context, resolution);
};

const resolveOne = (deps: ResolveDeps, story: StoryScenarios, scenario: SluggedScenario) => {
  const classification = deps.classify(factsOf(story, scenario));
  return variantNamespaces(classification).map((namespace) =>
    resolveVariant(deps, { story, scenario, classification, variant: deps.variant(namespace) }),
  );
};

/** Every variant of every scenario, in order: a scenario's variants in its namespaces' order. */
export const resolvePlans = (
  deps: ResolveDeps,
  stories: readonly StoryScenarios[],
): Promise<ScenarioOutcome[]> =>
  Promise.all(
    stories.flatMap((story) =>
      story.scenarios.flatMap((scenario) => resolveOne(deps, story, scenario)),
    ),
  );

/** The plans of the variants that have one, in order. */
export const plansOf = (outcomes: readonly ScenarioOutcome[]): ExecutionPlan[] =>
  outcomes.flatMap((outcome) => (outcome.plan === null ? [] : [outcome.plan]));
