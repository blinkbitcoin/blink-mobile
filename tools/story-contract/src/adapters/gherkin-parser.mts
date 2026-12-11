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

const toScenario = ({ name, steps }: GherkinScenario): Scenario => {
  const plain = steps.map(toStep);
  return { name, steps: plain, hash: scenarioHash(name, plain) };
};

type Child = {
  readonly scenario?: GherkinScenario;
  readonly rule?: { readonly children: readonly Child[] };
};

/** The scenarios of a feature, those inside a Rule included, in file order. */
const scenariosOf = (children: readonly Child[]): Scenario[] =>
  children.flatMap((child) => {
    if (child.scenario) return [toScenario(child.scenario)];
    return child.rule ? scenariosOf(child.rule.children) : [];
  });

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
    scenarios: scenariosOf(feature.children),
  };
};

export const gherkinParser = (): FeatureParser => ({ parse: parseFeature });
