import { type FixtureCatalog, fixtureProblems } from '../domain/fixture-catalog.mts';
import { unknownTexts } from '../domain/ir.mts';
import { type Override, parseOverride } from '../domain/override.mts';
import type { ProposedOverride } from '../domain/proposal.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import type { Rejected } from './check-steps.mts';

/*
 * A proposed override is valid when it names a pending scenario of its batch that has no
 * override yet, parses as a reviewed one would (its hash is the scenario's, filled in here,
 * never taken from the model), and looks only for text the app has.
 */

export type OverrideTarget = {
  /** The batch's pending scenarios, by `<story id>--<slug>`, with their hashes. */
  readonly scenarios: ReadonlyMap<string, string>;
  /** The override files that exist already. */
  readonly existing: ReadonlySet<string>;
  readonly catalog: StringCatalog;
  /** What the consumer's fixtures make; null: unchecked. */
  readonly fixtures?: FixtureCatalog | null;
};

export type OverrideCheck = {
  readonly valid: readonly Override[];
  readonly rejected: readonly Rejected[];
};

const checkOne = (target: OverrideTarget, proposed: ProposedOverride): Override => {
  const hash = target.scenarios.get(proposed.scenario);
  if (hash === undefined) throw new Error('names no pending scenario of the batch');
  const file = `${proposed.scenario}.yaml`;
  if (target.existing.has(file)) throw new Error(`${file} exists already`);
  const override = parseOverride(file, {
    hash,
    requires: proposed.requires,
    actions: JSON.parse(proposed.actions),
  });
  const unknown = unknownTexts(override.actions, target.catalog);
  if (unknown.length > 0) throw new Error(`text not in app: ${unknown.join(', ')}`);
  const asked = target.fixtures == null ? [] : fixtureProblems(override.actions, target.fixtures);
  if (asked.length > 0) throw new Error(`asks for ${asked.join('; ')}`);
  return override;
};

export const checkOverrides = (
  target: OverrideTarget,
  proposals: readonly ProposedOverride[],
): OverrideCheck => {
  const valid: Override[] = [];
  const rejected: Rejected[] = [];
  for (const proposed of proposals) {
    try {
      valid.push(checkOne(target, proposed));
    } catch (error) {
      rejected.push({
        proposal: `${proposed.scenario}: ${proposed.actions}`,
        reason: (error as Error).message.split('\n', 1)[0] as string,
      });
    }
  }
  return { valid, rejected };
};
