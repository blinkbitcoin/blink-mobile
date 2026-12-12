import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import {
  type Scenario as GherkinScenario,
  type Step as GherkinStep,
  IdGenerator,
} from '@cucumber/messages';
import { fail } from '../domain/errors.mts';
import {
  type ParsedFeature,
  type Scenario,
  type Step,
  type StepArgument,
  scenarioHash,
} from '../domain/story.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';

const argumentOf = ({ docString, dataTable }: GherkinStep): StepArgument | null => {
  if (docString)
    return {
      kind: 'docString',
      content: docString.content,
      mediaType: docString.mediaType ?? null,
    };
  if (dataTable)
    return {
      kind: 'dataTable',
      rows: dataTable.rows.map((row) => row.cells.map((cell) => cell.value)),
    };
  return null;
};

/** A step as the domain keeps it: the keyword trimmed, the argument only when there is one. */
const toStep = (step: GherkinStep): Step => {
  const plain = { keyword: step.keyword.trim(), text: step.text };
  const argument = argumentOf(step);
  return argument === null ? plain : { ...plain, argument };
};

/*
 * A feature's scenarios as Cucumber runs them, nothing of a scenario left out: the feature's
 * Background steps, then its Rule's, then the scenario's own; a Scenario Outline becomes one
 * scenario per Examples row, its <placeholders> filled in. What cannot be read that way fails,
 * never skipped: a flow without its Background would test another scenario than the story's.
 */

type Background = { readonly steps: readonly GherkinStep[] };

type Child = {
  readonly background?: Background;
  readonly scenario?: GherkinScenario;
  readonly rule?: {
    readonly name: string;
    readonly tags: readonly Tag[];
    readonly children: readonly Child[];
  };
};

type Tag = { readonly name: string };

const names = (tags: readonly Tag[]): string[] => tags.map((tag) => tag.name);

/** What a scenario takes from the feature and Rule it is in: their Background steps and tags. */
type Inherited = { readonly before: readonly Step[]; readonly tags: readonly string[] };

type Row = ReadonlyMap<string, string>;

const PLACEHOLDER = /<([^<>]+)>/g;

/** The text with each placeholder its row fills in; one the row does not fill fails. */
const fill = (text: string, row: Row, where: string): string =>
  text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = row.get(name);
    return value ?? fail('invalid-feature', `${where}: no Examples column fills ${whole}`);
  });

const filledArgument = (argument: StepArgument, row: Row, where: string): StepArgument =>
  argument.kind === 'docString'
    ? { ...argument, content: fill(argument.content, row, where) }
    : {
        ...argument,
        rows: argument.rows.map((cells) => cells.map((cell) => fill(cell, row, where))),
      };

const filledStep = (step: Step, row: Row, where: string): Step => {
  const text = fill(step.text, row, where);
  return step.argument === undefined
    ? { ...step, text }
    : { ...step, text, argument: filledArgument(step.argument, row, where) };
};

const scenarioOf = (
  name: string,
  steps: readonly Step[],
  { before, tags }: Inherited,
): Scenario => ({
  name,
  steps,
  hash: scenarioHash(name, steps),
  ...(before.length === 0 ? {} : { background: before.length }),
  ...(tags.length === 0 ? {} : { tags }),
});

/** Each Examples row as its column values, by column name, with its Examples' tags. */
const rowsOf = (
  outline: GherkinScenario,
  where: string,
): { readonly row: Row; readonly tags: string[] }[] => {
  if (outline.examples.length === 0)
    fail('invalid-feature', `${where}: a Scenario Outline needs Examples`);
  return outline.examples.flatMap((examples) => {
    const header = examples.tableHeader?.cells.map((cell) => cell.value);
    if (header === undefined)
      return fail('invalid-feature', `${where}: Examples without a header row`);
    return examples.tableBody.map((row) => ({
      row: new Map(row.cells.map((cell, index) => [String(header[index]), cell.value])),
      tags: names(examples.tags),
    }));
  });
};

/** One scenario per row: the outline's name with the row's values, so each slug is its own. */
const expandOutline = (outline: GherkinScenario, inherited: Inherited, path: string) => {
  const where = `${path}: "${outline.name}"`;
  return rowsOf(outline, where).map(({ row, tags }) => {
    const values = [...row].map(([column, value]) => `${column} ${value}`).join(', ');
    const steps = [...inherited.before, ...outline.steps.map(toStep)].map((step) =>
      filledStep(step, row, where),
    );
    return scenarioOf(`${fill(outline.name, row, where)} (${values})`, steps, {
      ...inherited,
      tags: [...inherited.tags, ...tags],
    });
  });
};

/** A Scenario Outline (or Template) expands by its Examples; a plain Scenario is as it is. */
const OUTLINE = /^Scenario (?:Outline|Template)$/;

const toScenarios = (scenario: GherkinScenario, inherited: Inherited, path: string) => {
  const own = { ...inherited, tags: [...inherited.tags, ...names(scenario.tags)] };
  return OUTLINE.test(scenario.keyword.trim())
    ? expandOutline(scenario, own, path)
    : [scenarioOf(scenario.name, [...inherited.before, ...scenario.steps.map(toStep)], own)];
};

/** The Background steps among the children, before every scenario's own. */
const backgroundOf = (children: readonly Child[]): Step[] =>
  children.flatMap((child) => (child.background ? child.background.steps.map(toStep) : []));

/**
 * The scenarios of a feature or Rule, in file order, each with the Backgrounds before it and
 * the tags of the Rule it is in, then its own (and its Examples'); the Feature's tags are the
 * feature's, not repeated on each scenario.
 */
const scenariosOf = (
  children: readonly Child[],
  inherited: Inherited,
  path: string,
): Scenario[] => {
  const here = { ...inherited, before: [...inherited.before, ...backgroundOf(children)] };
  // A child is a Background (taken above), a Scenario or a Rule: Gherkin has no other.
  return children.flatMap((child) => {
    if (child.scenario) return toScenarios(child.scenario, here, path);
    return child.rule
      ? scenariosOf(
          child.rule.children,
          { ...here, tags: [...here.tags, ...names(child.rule.tags)] },
          path,
        )
      : [];
  });
};

const parseDocument = (path: string, text: string) => {
  const parser = new Parser(
    new AstBuilder(IdGenerator.incrementing()),
    new GherkinClassicTokenMatcher(),
  );
  try {
    return parser.parse(text);
  } catch (error) {
    return fail('invalid-feature', `${path}: ${(error as Error).message}`);
  }
};

/** Cucumber's own Gherkin parser: a file it reads is a file every Cucumber tool reads. */
export const parseFeature = (path: string, text: string): ParsedFeature => {
  const feature = parseDocument(path, text).feature;
  if (feature === undefined) return fail('invalid-feature', `${path}: no Feature`);
  return {
    name: feature.name,
    tags: feature.tags.map((tag) => tag.name),
    scenarios: scenariosOf(feature.children, { before: [], tags: [] }, path),
  };
};

export const gherkinParser = (): FeatureParser => ({ parse: parseFeature });
