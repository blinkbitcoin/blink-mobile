import { fail } from '../domain/errors.mts';
import { overrideFile } from '../domain/flows.mts';
import type { Override } from '../domain/override.mts';
import { ABSTAIN, type Resolution } from '../domain/resolution.mts';
import { listLines } from '../domain/text.mts';
import type { ScenarioInput, StepResolver } from '../ports/step-resolver.mts';
import type { StoryScenarios } from './read-stories.mts';

/**
 * Answers a scenario with its reviewed override, if it has one; abstains otherwise. An
 * override reviewed against another version of the scenario is an error naming the file.
 */
export const overrideResolver = (overrides: readonly Override[]): StepResolver => {
  const byFile = new Map(overrides.map((override) => [override.file, override]));
  return {
    resolve: async ({ storyId, slug, scenario }: ScenarioInput): Promise<Resolution> => {
      const override = byFile.get(overrideFile(storyId, slug));
      if (override === undefined) return ABSTAIN;
      if (override.hash !== scenario.hash)
        fail(
          'stale-override',
          `${override.file} was reviewed against ${override.hash}, but the scenario is now ${scenario.hash}: review it again and update its hash`,
        );
      return {
        kind: 'resolved',
        actions: override.actions,
        requirements: override.requirements,
        by: `override ${override.file}`,
      };
    },
  };
};

/** Fails on an override no scenario has, such as one left behind by a renamed scenario. */
export const assertOverridesUsed = (
  overrides: readonly Override[],
  stories: readonly StoryScenarios[],
): void => {
  const files = new Set(
    stories.flatMap(({ entry, scenarios }) =>
      scenarios.map((scenario) => overrideFile(entry.id, scenario.slug)),
    ),
  );
  const orphans = overrides.filter((override) => !files.has(override.file));
  if (orphans.length > 0)
    fail(
      'invalid-override',
      `overrides for no scenario (renamed or removed?):\n${listLines(orphans.map((item) => item.file))}`,
    );
};
