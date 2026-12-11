import type { Action, FixtureParams, PlanFixture } from './ir.mts';

/*
 * A variant's setup: the fixture that brings the app into its namespace (a fresh account of
 * that kind, logged in) runs once, right after the clean launch, and the steps' requests of
 * the same fixture are folded into it. A step that asks for `account { level: 1 }` in a
 * custodial variant gets one level-1 custodial account, not a second account after the first.
 * A request that contradicts the variant (another kind of account) stays where the step put
 * it: the scenario switches state there on purpose.
 */

type FixtureAction = Extract<Action, { kind: 'runFixture' }>;

const isRequestOf = (name: string, action: Action): action is FixtureAction =>
  action.kind === 'runFixture' && action.name === name;

/** The two sets of parameters as one, or null when they give one key different values. */
const merged = (into: FixtureParams, params: FixtureParams): FixtureParams | null => {
  const clash = Object.entries(params).some(([key, value]) => key in into && into[key] !== value);
  return clash ? null : { ...into, ...params };
};

type Folded = { readonly params: FixtureParams; readonly rest: readonly Action[] };

const fold =
  (name: string) =>
  (folded: Folded, action: Action): Folded => {
    const params = isRequestOf(name, action) ? merged(folded.params, action.params) : null;
    return params === null
      ? { params: folded.params, rest: [...folded.rest, action] }
      : { params, rest: folded.rest };
  };

/** The leading launch, if the actions start with one, and everything after it. */
const splitLaunch = (actions: readonly Action[]) =>
  actions[0]?.kind === 'launch'
    ? { launch: [actions[0]], after: actions.slice(1) }
    : { launch: [], after: actions };

/**
 * The actions with the variant's fixture run once after the launch, every compatible request
 * of it merged in; unchanged when the variant has no fixture.
 */
export const withSetup = (actions: readonly Action[], fixture: PlanFixture): readonly Action[] => {
  if (fixture === null) return actions;
  const { launch, after } = splitLaunch(actions);
  const step = fold(fixture.name);
  let folded: Folded = { params: fixture.params, rest: [] };
  for (const action of after) folded = step(folded, action);
  const { params, rest } = folded;
  const setup: Action = { kind: 'runFixture', name: fixture.name, params };
  return [...launch, setup, ...rest];
};
