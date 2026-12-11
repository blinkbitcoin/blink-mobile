import type { Action } from '../domain/ir.mts';
import type { RequirementKind } from '../domain/requirements.mts';
import type {
  FixtureRequest,
  Keyword,
  StepBuild,
  StepContext,
  StepDefinition,
} from '../domain/step-definition.mts';

/**
 * The parameters a Cucumber Expression captures, one string per `{…}`: every parameter
 * reaches the builder as a string, `{int}` included.
 */
export type ExpressionParams<Expression extends string> =
  Expression extends `${string}{${string}}${infer Rest}` ? [string, ...ExpressionParams<Rest>] : [];

/** A builder: the expression's parameters, then the step's context. Null declines the step. */
export type Builder<Expression extends string> = (
  ...args: [...ExpressionParams<Expression>, StepContext]
) => readonly Action[] | null;

export type StepOptions = {
  /** What the scenario needs to run once it uses this step (`physical-device:camera`, …). */
  readonly requires?: readonly RequirementKind[];
  /** Fixtures run before the step's own actions. */
  readonly fixtures?: readonly FixtureRequest[];
  /** Breaks a tie with another definition matching the same step: the higher one wins. */
  readonly priority?: number;
};

const define =
  (keyword: Keyword | null) =>
  <Expression extends string>(
    expression: Expression,
    build: Builder<Expression>,
    options: StepOptions = {},
  ): StepDefinition => ({
    expression,
    keyword,
    build: build as unknown as StepBuild,
    requires: options.requires ?? [],
    fixtures: options.fixtures ?? [],
    priority: options.priority ?? 0,
    source: '',
  });

/** A step of any keyword: `step('I tap {string}', (label) => [tap(text(label))])`. */
export const step = define(null);
/**
 * Steps only one keyword matches (with the `And`/`But` after it). Capitalised as in
 * cucumber-js; a module exporting `then` would make itself awaitable.
 */
export const Given = define('Given');
export const When = define('When');
export const Then = define('Then');

export const fixture = (name: string, params: FixtureRequest['params'] = {}): FixtureRequest => ({
  name,
  params,
});
