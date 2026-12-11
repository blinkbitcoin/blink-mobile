import { i18nStringCatalog, openStringCatalog } from '../adapters/i18n-string-catalog.mts';
import { libraryStepResolver } from '../adapters/library-step-resolver.mts';
import { fail } from '../domain/errors.mts';
import type { Action } from '../domain/ir.mts';
import { describePending, type Resolution } from '../domain/resolution.mts';
import type { StepDefinition } from '../domain/step-definition.mts';
import { type Step, scenarioHash } from '../domain/story.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';

/*
 * Helpers for a consumer's step-library tests: resolve Gherkin lines against the library
 * exactly as `compile` does, without stories, files or a CLI.
 *
 *   const steps = stepTester(library);
 *   assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
 */

export type { StringCatalog };
export { i18nStringCatalog, openStringCatalog };

const LINE = /^(Given|When|Then|And|But|\*) (.+)$/;

/** A Gherkin step line (`When I tap "Send"`) as a step. */
export const parseStep = (line: string): Step => {
  const [, keyword, text] = LINE.exec(line.trim()) ?? fail('usage', `not a step line: "${line}"`);
  return { keyword: keyword as string, text: text as string };
};

export type StepTester = {
  /** The resolution of a scenario made of these lines, as compiling would get it. */
  resolve(lines: string | readonly string[]): Promise<Resolution>;
  /** The actions the lines resolve to; fails naming the steps when any is pending. */
  actions(lines: string | readonly string[]): Promise<readonly Action[]>;
};

/** A tester over the definitions; the catalog defaults to one that has every text. */
export const stepTester = (
  definitions: readonly StepDefinition[],
  catalog: StringCatalog = openStringCatalog(),
): StepTester => {
  const resolver = libraryStepResolver({
    definitions: definitions.map((definition) => ({
      ...definition,
      source: definition.source || 'test',
    })),
    catalog,
  });
  const resolve = (lines: string | readonly string[]) => {
    const steps = (typeof lines === 'string' ? [lines] : lines).map(parseStep);
    const scenario = { name: 'test', steps, hash: scenarioHash('test', steps) };
    return resolver.resolve({ storyId: 'test-001', slug: 'test', scenario });
  };
  return {
    resolve,
    actions: async (lines) => {
      const resolution = await resolve(lines);
      if (resolution.kind === 'resolved') return resolution.actions;
      const { steps } = resolution as Extract<Resolution, { kind: 'pending' }>;
      return fail('pending', steps.map(describePending).join('\n'));
    },
  };
};
