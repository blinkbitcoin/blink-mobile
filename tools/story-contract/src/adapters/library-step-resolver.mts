import {
  type Argument,
  CucumberExpression,
  ParameterTypeRegistry,
} from '@cucumber/cucumber-expressions';
import { fail } from '../domain/errors.mts';
import { type Action, unknownTexts } from '../domain/ir.mts';
import type { Requirement, RequirementKind } from '../domain/requirements.mts';
import type { PendingStep, Resolution } from '../domain/resolution.mts';
import type { Keyword, StepContext, StepDefinition } from '../domain/step-definition.mts';
import type { Step } from '../domain/story.mts';
import type { AppMap } from '../ports/app-map.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { emptyAppMap } from './json-app-map.mts';

/*
 * Resolves each step against the consumer's step library with Cucumber Expressions. Matching
 * is deterministic: a step two definitions match is an error naming both, unless their
 * priorities differ. A step no definition matches, that its definition declines (its builder
 * answers null, as when the app map cannot reach the screen it names), or whose actions quote
 * text the app does not have leaves the scenario pending.
 */

export type LibraryOptions = {
  readonly definitions: readonly StepDefinition[];
  readonly catalog: StringCatalog;
  /** The screens `navigateTo` reaches; without one, every navigation is declined. */
  readonly appMap?: AppMap;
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

/** What a builder's `navigateTo` calls came to: the map's reasons, and what the paths need. */
type Trail = { readonly declines: string[]; readonly requires: RequirementKind[] };

const contextOf = (appMap: AppMap, trail: Trail, base: StepInput): StepContext => ({
  keyword: base.keyword,
  argument: base.step.argument ?? null,
  navigateTo: (screen) => {
    const navigation = appMap.navigate(screen);
    if (navigation.kind === 'none') {
      trail.declines.push(navigation.reason);
      return null;
    }
    trail.requires.push(...navigation.requires);
    return navigation.actions;
  },
});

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

type Library = {
  readonly compiled: readonly Compiled[];
  readonly catalog: StringCatalog;
  readonly appMap: AppMap;
};

/** A declined step: pending on the app map's reason when navigation declined it. */
const declined = (line: string, match: Match, trail: Trail): StepResult => ({
  pending:
    trail.declines.length > 0
      ? trail.declines.map((detail) => ({ step: line, kind: 'unknown-screen', detail }))
      : [{ step: line, kind: 'declined', detail: describe(match.definition) }],
});

const matchStep = (library: Library, input: StepInput, line: string): Match | null => {
  const { step, keyword } = input;
  const matches = library.compiled.flatMap(({ definition, expression }): Match[] => {
    if (definition.keyword !== null && definition.keyword !== keyword) return [];
    const args = expression.match(step.text);
    return args === null ? [] : [{ definition, args }];
  });
  return choose(matches, `${input.storyId}: "${line}"`);
};

const resolveStep = (library: Library, input: StepInput): StepResult => {
  const line = `${input.keyword} ${input.step.text}`;
  const match = matchStep(library, input, line);
  if (match === null) return { pending: [{ step: line, kind: 'unmatched', detail: '' }] };
  const trail: Trail = { declines: [], requires: [] };
  const actions = buildStep(match, contextOf(library.appMap, trail, input));
  if (actions === null) return declined(line, match, trail);
  const unknown = unknownTexts(actions, (value) => library.catalog.has(value));
  if (unknown.length > 0)
    return { pending: unknown.map((detail) => ({ step: line, kind: 'unknown-text', detail })) };
  const kinds = [...new Set([...match.definition.requires, ...trail.requires])];
  return { actions, requirements: kinds.map((kind) => ({ kind, reason: line })) };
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

export const libraryStepResolver = ({
  definitions,
  catalog,
  appMap = emptyAppMap(),
}: LibraryOptions): StepResolver => {
  const registry = new ParameterTypeRegistry();
  const library: Library = {
    compiled: definitions.map((definition) => compile(definition, registry)),
    catalog,
    appMap,
  };
  return {
    resolve: async ({ storyId, scenario }: ScenarioInput) => {
      const keywords = effectiveKeywords(scenario.steps);
      const results = scenario.steps.map((step, index) =>
        resolveStep(library, { step, keyword: keywords[index] as Keyword, storyId }),
      );
      return combine(results);
    },
  };
};
