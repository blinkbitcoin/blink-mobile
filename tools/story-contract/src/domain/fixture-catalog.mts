import { fail } from './errors.mts';
import type { Action } from './ir.mts';

/*
 * What the consumer's fixtures can make, as a catalog it keeps beside them
 * (`contract.fixtureCatalog`): each fixture by name, what it does, and the parameters it
 * takes with what each means. A step may only ask for these: the fixture service fails a flow
 * on anything else, so `propose` tells the model the catalog and rejects a proposal that asks
 * for a fixture or a parameter it lacks, before anyone reviews it. A module, not the fixtures
 * themselves, as those connect to a backend when they load.
 */

export type FixtureEntry = {
  readonly description: string;
  /** Each parameter it takes, with what it means and the values it takes. */
  readonly params: ReadonlyMap<string, string>;
};

export type FixtureCatalog = ReadonlyMap<string, FixtureEntry>;

type Fields = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, where: string): string =>
  typeof value === 'string' && value !== ''
    ? value
    : fail('config', `${where} must be a description`);

const entryOf = (name: string, raw: unknown, file: string): FixtureEntry => {
  const where = `${file}: ${name}`;
  if (!isRecord(raw)) return fail('config', `${where} must be an object`);
  const params = raw.params ?? {};
  if (!isRecord(params)) return fail('config', `${where}.params must be an object`);
  return {
    description: text(raw.description, `${where}.description`),
    params: new Map(
      Object.entries(params).map(([param, meaning]) => [
        param,
        text(meaning, `${where}.params.${param}`),
      ]),
    ),
  };
};

/** The catalog module's default export: `{ <fixture>: { description, params: { <param>: meaning } } }`. */
export const parseFixtureCatalog = (raw: unknown, file: string): FixtureCatalog => {
  if (!isRecord(raw)) return fail('config', `${file} must export the fixtures by name`);
  return new Map(Object.entries(raw).map(([name, entry]) => [name, entryOf(name, entry, file)]));
};

/** The fixture requests among the actions, a switch's follow-up steps included. */
const requestsOf = (actions: readonly Action[]): Extract<Action, { kind: 'runFixture' }>[] =>
  actions.flatMap((action) => {
    if (action.kind === 'runFixture') return [action];
    return action.kind === 'setSwitch' ? requestsOf(action.after ?? []) : [];
  });

/** What the actions ask of fixtures the catalog does not have, each once, in order. */
export const fixtureProblems = (actions: readonly Action[], catalog: FixtureCatalog): string[] => {
  const problems = requestsOf(actions).flatMap(({ name, params }) => {
    const entry = catalog.get(name);
    if (entry === undefined)
      return [`no fixture "${name}" (there are ${[...catalog.keys()].join(', ')})`];
    return Object.keys(params)
      .filter((param) => !entry.params.has(param))
      .map(
        (param) => `${name} takes no "${param}" (it takes ${[...entry.params.keys()].join(', ')})`,
      );
  });
  return [...new Set(problems)];
};

/** The catalog as the model reads it: each fixture, what it does, and its parameters. */
export const describeFixtures = (catalog: FixtureCatalog): string =>
  [...catalog]
    .map(([name, { description, params }]) =>
      [
        `- ${name}: ${description}`,
        ...[...params].map(([param, meaning]) => `  - ${param}: ${meaning}`),
      ].join('\n'),
    )
    .join('\n');
