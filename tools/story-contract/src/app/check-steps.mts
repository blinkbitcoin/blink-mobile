import { type FixtureCatalog, fixtureProblems } from '../domain/fixture-catalog.mts';
import type { Action } from '../domain/ir.mts';
import { parseActions } from '../domain/override.mts';
import type { ProposedStep } from '../domain/proposal.mts';
import {
  assembleModule,
  definitionProblem,
  type ImportSource,
  type LineRange,
} from '../domain/proposal-module.mts';
import { describePending, type Resolution } from '../domain/resolution.mts';

type PendingResolution = Extract<Resolution, { kind: 'pending' }>;

import { type StepDefinition, stepDefinitionsOf } from '../domain/step-definition.mts';
import { parseStepLine, type Step, scenarioHash } from '../domain/story.mts';
import { toBytes } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { ModuleLoader } from '../ports/module-loader.mts';
import type { StepResolver } from '../ports/step-resolver.mts';
import type { TypeChecker, TypeDiagnostic } from '../ports/type-checker.mts';

/*
 * A proposed step is valid only once it has passed, in order: a static check (one plain DSL
 * call, real example lines from the batch, example actions in the IR), the type checker,
 * which sees the module exactly as it is written, and the step tester (the live library plus
 * this definition, the app's strings checked), where each example line must resolve to the
 * actions proposed with it and no live definition may match it too.
 */

export type StepCheckDeps = {
  readonly fs: FileSystem;
  readonly typeChecker: TypeChecker;
  readonly loader: ModuleLoader;
  /** A resolver over definitions as a compile builds one, with the app's strings. */
  readonly resolverFor: (definitions: readonly StepDefinition[]) => StepResolver;
  /** What the consumer's fixtures make: a step asking for anything else is rejected; null: unchecked. */
  readonly fixtures: FixtureCatalog | null;
};

export type StepModuleTarget = {
  /** The absolute path the module is written to. */
  readonly file: string;
  readonly header: readonly string[];
  readonly sources: readonly ImportSource[];
  readonly live: readonly StepDefinition[];
  /**
   * The batch's pending lines, each with the namespace of the first scenario it is pending
   * in (which picks its paths through the app map); every example must be one of them.
   */
  readonly pendingLines: ReadonlyMap<string, string | null>;
};

/** An example line, the actions it must resolve to, and the namespace it resolves in. */
export type StepCase = readonly [string, readonly Action[], string | null];

export type CheckedStep = { readonly step: ProposedStep; readonly cases: readonly StepCase[] };

export type Rejected = { readonly proposal: string; readonly reason: string };

export type StepCheck = {
  readonly valid: readonly CheckedStep[];
  readonly rejected: readonly Rejected[];
  /** The module of the valid steps, or null when none is. */
  readonly module: string | null;
};

const why = (error: unknown): string => (error as Error).message.split('\n', 1)[0] as string;

const casesOf = (step: ProposedStep, pending: ReadonlyMap<string, string | null>): StepCase[] => {
  if (step.examples.length === 0) throw new Error('has no example lines');
  return step.examples.map(({ line, actions }) => {
    if (!pending.has(line)) throw new Error(`example "${line}" is not a pending line of the batch`);
    return [
      line,
      parseActions(`example "${line}"`, JSON.parse(actions)),
      pending.get(line) ?? null,
    ];
  });
};

type Static = { readonly checked: CheckedStep } | { readonly reason: string };

const staticCheck = (step: ProposedStep, pending: ReadonlyMap<string, string | null>): Static => {
  const problem = definitionProblem(step.definition);
  if (problem !== null) return { reason: `the definition ${problem}` };
  try {
    return { checked: { step, cases: casesOf(step, pending) } };
  } catch (error) {
    return { reason: why(error) };
  }
};

const assemble = (target: StepModuleTarget, steps: readonly CheckedStep[]) =>
  assembleModule({
    header: target.header,
    sources: target.sources,
    definitions: steps.map((item) => item.step.definition),
  });

type Pass = { readonly steps: readonly CheckedStep[]; readonly rejected: Rejected[] };

type Judged = { readonly item: CheckedStep; readonly errors: readonly TypeDiagnostic[] };

/**
 * Each definition with the type errors on its lines; when no definition holds one (an error
 * in the generated header), every definition takes them all, as nothing can be kept.
 */
const judge = (
  steps: readonly CheckedStep[],
  ranges: readonly LineRange[],
  errors: readonly TypeDiagnostic[],
): Judged[] => {
  const judged = steps.map((item, index) => {
    const range = ranges[index] as LineRange;
    const own = errors.filter((error) => error.line >= range.first && error.line <= range.last);
    return { item, errors: own };
  });
  const blamed = judged.some((entry) => entry.errors.length > 0);
  return blamed ? judged : judged.map((entry) => ({ ...entry, errors }));
};

/** Drops the definitions the type checker faults, one round at a time, until none is. */
const typeCheck = async (deps: StepCheckDeps, target: StepModuleTarget, pass: Pass) => {
  let steps = pass.steps;
  while (steps.length > 0) {
    const { text, ranges } = assemble(target, steps);
    await deps.fs.write(target.file, toBytes(text));
    const all = await deps.typeChecker.check([target.file]);
    const errors = all.filter((error) => error.file === target.file);
    const judged = judge(steps, ranges, errors);
    for (const { item, errors: own } of judged.filter((entry) => entry.errors.length > 0))
      pass.rejected.push({
        proposal: item.step.definition,
        reason: `type error: ${own.map((error) => error.message).join('; ')}`,
      });
    steps = judged.filter((entry) => entry.errors.length === 0).map((entry) => entry.item);
    if (errors.length === 0) return steps;
  }
  return steps;
};

/** Object keys in order, so two action lists compare by content alone. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).toSorted(([a], [b]) => a.localeCompare(b)))
      : inner,
  );

const testCase = async (
  {
    resolver,
    fixtures,
  }: { readonly resolver: StepResolver; readonly fixtures: FixtureCatalog | null },
  [line, actions, namespace]: StepCase,
) => {
  // An example is a pending line of the batch, so it always parses.
  const steps = [parseStepLine(line) as Step];
  const resolution = await resolver.resolve({
    storyId: 'proposal',
    slug: 'proposal',
    namespace,
    scenario: { name: 'proposal', steps, hash: scenarioHash('proposal', steps) },
  });
  // The library resolver answers a plan or pending steps, never abstains.
  if (resolution.kind !== 'resolved')
    throw new Error((resolution as PendingResolution).steps.map(describePending).join('; '));
  const asked = fixtures === null ? [] : fixtureProblems(resolution.actions, fixtures);
  if (asked.length > 0) throw new Error(`"${line}" asks for ${asked.join('; ')}`);
  if (canonical(resolution.actions) !== canonical(actions))
    throw new Error(
      `"${line}" resolves to ${canonical(resolution.actions)}, not the proposed actions`,
    );
};

type Loaded = { readonly item: unknown; readonly checked: CheckedStep };

const stepTest = async (
  deps: StepCheckDeps,
  target: StepModuleTarget,
  { item, checked }: Loaded,
) => {
  const [definition] = stepDefinitionsOf(target.file, [item]);
  const resolver = deps.resolverFor([...target.live, definition as StepDefinition]);
  for (const testcase of checked.cases)
    await testCase({ resolver, fixtures: deps.fixtures }, testcase);
};

const tested = async (deps: StepCheckDeps, target: StepModuleTarget, pass: Pass) => {
  const loaded = (await deps.loader.load(target.file)).default;
  const items: readonly unknown[] = Array.isArray(loaded) ? loaded : [];
  const valid: CheckedStep[] = [];
  for (const [index, checked] of pass.steps.entries()) {
    try {
      await stepTest(deps, target, { item: items[index], checked });
      valid.push(checked);
    } catch (error) {
      pass.rejected.push({
        proposal: checked.step.definition,
        reason: `step tester: ${why(error)}`,
      });
    }
  }
  return valid;
};

export const checkSteps = async (
  deps: StepCheckDeps,
  target: StepModuleTarget,
  steps: readonly ProposedStep[],
): Promise<StepCheck> => {
  const rejected: Rejected[] = [];
  const candidates = steps.flatMap((step) => {
    const result = staticCheck(step, target.pendingLines);
    if ('checked' in result) return [result.checked];
    rejected.push({ proposal: step.definition, reason: result.reason });
    return [];
  });
  const typed = await typeCheck(deps, target, { steps: candidates, rejected });
  const valid = typed.length === 0 ? [] : await tested(deps, target, { steps: typed, rejected });
  if (valid.length === 0) await deps.fs.remove(target.file);
  return { valid, rejected, module: valid.length === 0 ? null : assemble(target, valid).text };
};
