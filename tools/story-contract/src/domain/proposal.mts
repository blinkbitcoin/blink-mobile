import { fail } from './errors.mts';

/*
 * What a model proposes for one batch of pending step patterns: step definitions (source
 * text in the DSL, each with example lines and the actions they must resolve to) and, for
 * scenarios no definition generalises to, overrides. Plain strings throughout, so the schema
 * stays flat enough for every provider's structured-output mode; the actions are a JSON array
 * of IR actions, parsed and checked like an override's.
 */

export type ProposedExample = {
  /** A step line with its effective keyword, as `When I tap "Send"`. */
  readonly line: string;
  /** The JSON array of IR actions the line must resolve to. */
  readonly actions: string;
};

export type ProposedStep = {
  /** The pending pattern it answers, as pending-steps.md writes it. */
  readonly pattern: string;
  /** One DSL call: `When('I tap it', () => [tap(text('Send'))], { requires: [...] })`. */
  readonly definition: string;
  readonly examples: readonly ProposedExample[];
};

export type ProposedOverride = {
  /** The scenario, as `<story id>--<scenario slug>`. */
  readonly scenario: string;
  readonly requires: readonly string[];
  /** The JSON array of IR actions of the whole scenario. */
  readonly actions: string;
};

export type ProposalOutput = {
  readonly steps: readonly ProposedStep[];
  readonly overrides: readonly ProposedOverride[];
};

const object = (
  properties: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

const STRING = { type: 'string' };
const listOf = (items: unknown) => ({ type: 'array', items });

/** Every object closed and every field required: what strict structured output asks for. */
export const PROPOSAL_SCHEMA = object({
  steps: listOf(
    object({
      pattern: STRING,
      definition: STRING,
      examples: listOf(object({ line: STRING, actions: STRING })),
    }),
  ),
  overrides: listOf(object({ scenario: STRING, requires: listOf(STRING), actions: STRING })),
});

type Fields = Readonly<Record<string, unknown>>;

const invalid = (why: string): never => fail('invalid-proposal', `the proposal ${why}`);

const record = (value: unknown, where: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : invalid(`has no object at ${where}`);

const list = (value: unknown, where: string): readonly unknown[] =>
  Array.isArray(value) ? value : invalid(`has no list at ${where}`);

const text = (fields: Fields, key: string, where: string): string => {
  const value = fields[key];
  return typeof value === 'string' ? value : invalid(`has no text at ${where}.${key}`);
};

const toExample = (value: unknown, where: string): ProposedExample => {
  const fields = record(value, where);
  return { line: text(fields, 'line', where), actions: text(fields, 'actions', where) };
};

const toStep = (value: unknown, index: number): ProposedStep => {
  const where = `steps[${index}]`;
  const fields = record(value, where);
  return {
    pattern: text(fields, 'pattern', where),
    definition: text(fields, 'definition', where),
    examples: list(fields.examples, `${where}.examples`).map((item, at) =>
      toExample(item, `${where}.examples[${at}]`),
    ),
  };
};

const toOverride = (value: unknown, index: number): ProposedOverride => {
  const where = `overrides[${index}]`;
  const fields = record(value, where);
  const requires = list(fields.requires, `${where}.requires`).map((item) =>
    typeof item === 'string' ? item : invalid(`has a requirement that is not text at ${where}`),
  );
  return {
    scenario: text(fields, 'scenario', where),
    requires,
    actions: text(fields, 'actions', where),
  };
};

/** A model's answer as a proposal, or a failure naming the first thing out of shape. */
export const parseProposalOutput = (value: unknown): ProposalOutput => {
  const fields = record(value, 'the top');
  return {
    steps: list(fields.steps, 'steps').map(toStep),
    overrides: list(fields.overrides, 'overrides').map(toOverride),
  };
};
