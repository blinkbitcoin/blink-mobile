import { i18nStringCatalog, openStringCatalog } from '../adapters/i18n-string-catalog.mts';
import { emptyAppMap, jsonAppMap } from '../adapters/json-app-map.mts';
import { libraryStepResolver } from '../adapters/library-step-resolver.mts';
import { fail } from '../domain/errors.mts';
import type { Action } from '../domain/ir.mts';
import { describePending, type Resolution } from '../domain/resolution.mts';
import type { StepDefinition } from '../domain/step-definition.mts';
import { parseStepLine, type Step, scenarioHash } from '../domain/story.mts';
import type { AppMap } from '../ports/app-map.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';

/*
 * Helpers for a consumer's step-library tests: resolve Gherkin lines against the library
 * exactly as `compile` does, without stories, files or a CLI.
 *
 *   const steps = stepTester(library);
 *   assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
 */

export type { AppMap, StringCatalog };
export { emptyAppMap, i18nStringCatalog, jsonAppMap, openStringCatalog };

/** A Gherkin step line (`When I tap "Send"`) as a step. */
export const parseStep = (line: string): Step =>
  parseStepLine(line) ?? fail('usage', `not a step line: "${line}"`);

/**
 * Lines resolve as a scenario in the namespace (`namespaces.mts`) would, which picks its paths
 * through the app map; none by default, which takes only the paths that hold for every one.
 */
export type StepTester = {
  /** The resolution of a scenario made of these lines, as compiling would get it. */
  resolve(lines: string | readonly string[], namespace?: string | null): Promise<Resolution>;
  /** The actions the lines resolve to; fails naming the steps when any is pending. */
  actions(lines: string | readonly string[], namespace?: string | null): Promise<readonly Action[]>;
};

/**
 * A tester over the definitions; the catalog defaults to one that has every text, the app map
 * to one with no screens.
 */
export const stepTester = (
  definitions: readonly StepDefinition[],
  catalog: StringCatalog = openStringCatalog(),
  appMap: AppMap = emptyAppMap(),
): StepTester => {
  const resolver = libraryStepResolver({
    definitions: definitions.map((definition) => ({
      ...definition,
      source: definition.source || 'test',
    })),
    catalog,
    appMap,
  });
  const resolve = (lines: string | readonly string[], namespace: string | null = null) => {
    const steps = (typeof lines === 'string' ? [lines] : lines).map(parseStep);
    const scenario = { name: 'test', steps, hash: scenarioHash('test', steps) };
    // A step tested on its own: as if a step before it had shown the screen drew.
    return resolver.resolve({
      storyId: 'test-001',
      slug: 'test',
      namespace,
      scenario,
      drawn: true,
    });
  };
  return {
    resolve,
    actions: async (lines, namespace) => {
      const resolution = await resolve(lines, namespace);
      if (resolution.kind === 'resolved') return resolution.actions;
      const { steps } = resolution as Extract<Resolution, { kind: 'pending' }>;
      return fail('pending', steps.map(describePending).join('\n'));
    },
  };
};
