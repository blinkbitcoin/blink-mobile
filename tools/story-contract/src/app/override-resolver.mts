import { overrideFile } from '../domain/flows.mts';
import type { Override } from '../domain/override.mts';
import { ABSTAIN, type Resolution } from '../domain/resolution.mts';
import type { Orphan } from '../domain/review.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';
import type { StoryScenarios } from './read-stories.mts';

/**
 * Answers a scenario with its reviewed override, if it has one; abstains otherwise. An
 * override reviewed against another version of the scenario is stale: the scenario is held
 * for review (`review.mts`), naming the file and both hashes.
 */
export const overrideResolver = (overrides: readonly Override[]): StepResolver => {
  const byFile = new Map(overrides.map((override) => [override.file, override]));
  return {
    resolve: async ({ storyId, slug, scenario }: ScenarioInput): Promise<Resolution> => {
      const override = byFile.get(overrideFile(storyId, slug));
      if (override === undefined) return ABSTAIN;
      if (override.hash !== scenario.hash)
        return {
          kind: 'stale',
          stale: {
            kind: 'override',
            entry: `override ${override.file}`,
            was: override.hash,
            now: scenario.hash,
          },
        };
      return {
        kind: 'resolved',
        actions: override.actions,
        requirements: override.requirements,
        by: `override ${override.file}`,
      };
    },
  };
};

/** Overrides no scenario has, such as ones left behind by a renamed or removed scenario. */
export const overrideOrphans = (
  overrides: readonly Override[],
  stories: readonly StoryScenarios[],
): Orphan[] => {
  const files = new Set(
    stories.flatMap(({ entry, scenarios }) =>
      scenarios.map((scenario) => overrideFile(entry.id, scenario.slug)),
    ),
  );
  return overrides
    .filter((override) => !files.has(override.file))
    .map((override) => ({ entry: `override ${override.file}` }));
};
