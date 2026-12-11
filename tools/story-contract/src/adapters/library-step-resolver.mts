import {
  type Argument,
  CucumberExpression,
  ParameterTypeRegistry,
} from '@cucumber/cucumber-expressions';
import { fail } from '../domain/errors.mts';
import { type Action, selectorsOf } from '../domain/ir.mts';
import type { Requirement } from '../domain/requirements.mts';
import type { PendingStep, Resolution } from '../domain/resolution.mts';
import type { Keyword, StepContext, StepDefinition } from '../domain/step-definition.mts';
import type { Step } from '../domain/story.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';

/*
 * Resolves each step against the consumer's step library with Cucumber Expressions. Matching
 * is deterministic: a step two definitions match is an error naming both, unless their
 * priorities differ. A step no definition matches, that its definition declines (its builder
 * answers null), or whose actions quote text the app does not have leaves the scenario pending.
 */

export type LibraryOptions = {
  readonly definitions: readonly StepDefinition[];
  readonly catalog: StringCatalog;
};

type Compiled = { readonly definition: StepDefinition; readonly expression: CucumberExpression };

type Match = { readonly definition: StepDefinition; readonly args: readonly Argument[] };

type StepResult =
  | { readonly actions: readonly Action[]; readonly requirements: readonly Requirement[] }
  | { readonly pending: readonly PendingStep[] };

/** `And` and `But` (and `*`) continue the keyword of the step before. */
const KEYWORDS: Readonly<Record<string, Keyword>> = { Given: 'Given', When: 'When', Then: 'Then' };

export const effectiveKeywords = (steps: readonly Step[]): Keyword[] => {
  const keywords: Keyword[] = [];
  for (const step of steps) keywords.push(KEYWORDS[step.keyword] ?? keywords.at(-1) ?? 'Given');
  return keywords;
};

const compile = (definition: StepDefinition, registry: ParameterTypeRegistry): Compiled => {
  try {
    return { definition, expression: new CucumberExpression(definition.expression, registry) };
  } catch (error) {
    const why = (error as Error).message.split('\n', 1)[0];
    return fail('invalid-step-library', `${definition.source}: '${definition.expression}': ${why}`);
  }
};

const describe = (definition: StepDefinition): string =>
  `'${definition.expression}' (${definition.source})`;

/** The match with the highest priority; two at the top is an error naming both. */
const choose = (matches: readonly Match[], where: string): Match | null => {
  const top = Math.max(...matches.map((match) => match.definition.priority));
  const best = matches.filter((match) => match.definition.priority === top);
  const [first, second] = best;
  if (first !== undefined && second !== undefined)
    fail(
      'ambiguous-step',
      `${where} matches both ${describe(first.definition)} and ${describe(second.definition)}, at priority ${top}; give one a higher priority`,
    );
  return first ?? null;
};

const CHECKED_SELECTORS: ReadonlySet<string> = new Set(['text', 'a11yLabel']);

const unknownTexts = (actions: readonly Action[], catalog: StringCatalog): string[] => [
  ...new Set(
    actions
      .flatMap(selectorsOf)
      .filter((selector) => CHECKED_SELECTORS.has(selector.kind) && !catalog.has(selector.value))
      .map((selector) => selector.value),
  ),
];

/** The step's actions after its fixtures, or null when the definition declines it. */
const buildStep = (match: Match, context: StepContext): readonly Action[] | null => {
  const { definition, args } = match;
  const values = args.map((arg) => String(arg.getValue(null)));
  const built = definition.build(...values, context);
  if (built === null) return null;
  const fixtures = definition.fixtures.map(
    ({ name, params }): Action => ({ kind: 'runFixture', name, params }),
  );
  return [...fixtures, ...built];
};

type StepInput = { readonly step: Step; readonly keyword: Keyword; readonly storyId: string };

const resolveStep = (
  compiled: readonly Compiled[],
  catalog: StringCatalog,
  input: StepInput,
): StepResult => {
  const { step, keyword } = input;
  const line = `${keyword} ${step.text}`;
  const matches = compiled.flatMap(({ definition, expression }): Match[] => {
    if (definition.keyword !== null && definition.keyword !== keyword) return [];
    const args = expression.match(step.text);
    return args === null ? [] : [{ definition, args }];
  });
  const match = choose(matches, `${input.storyId}: "${line}"`);
  if (match === null) return { pending: [{ step: line, kind: 'unmatched', detail: '' }] };
  const actions = buildStep(match, { keyword, argument: step.argument ?? null });
  if (actions === null)
    return { pending: [{ step: line, kind: 'declined', detail: describe(match.definition) }] };
  const unknown = unknownTexts(actions, catalog);
  if (unknown.length > 0)
    return { pending: unknown.map((detail) => ({ step: line, kind: 'unknown-text', detail })) };
  const requirements = match.definition.requires.map((kind) => ({ kind, reason: line }));
  return { actions, requirements };
};

const combine = (results: readonly StepResult[]): Resolution => {
  const pending = results.flatMap((result) => ('pending' in result ? result.pending : []));
  if (pending.length > 0) return { kind: 'pending', steps: pending };
  const resolved = results as readonly Exclude<StepResult, { pending: unknown }>[];
  return {
    kind: 'resolved',
    actions: resolved.flatMap((result) => result.actions),
    requirements: resolved.flatMap((result) => result.requirements),
    by: 'library',
  };
};

export const libraryStepResolver = ({ definitions, catalog }: LibraryOptions): StepResolver => {
  const registry = new ParameterTypeRegistry();
  const compiled = definitions.map((definition) => compile(definition, registry));
  return {
    resolve: async ({ storyId, scenario }: ScenarioInput) => {
      const keywords = effectiveKeywords(scenario.steps);
      const results = scenario.steps.map((step, index) =>
        resolveStep(compiled, catalog, { step, keyword: keywords[index] as Keyword, storyId }),
      );
      return combine(results);
    },
  };
};
