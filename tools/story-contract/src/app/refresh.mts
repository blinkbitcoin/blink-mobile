import type { Classification, ScenarioFacts } from '../domain/classify.mts';
import { flowName } from '../domain/flows.mts';
import { UNCLASSIFIED } from '../domain/namespaces.mts';
import type { ScenarioOutcome } from '../domain/outcome.mts';
import {
  type Changes,
  freshKeys,
  type RefreshReport,
  type StorySnapshot,
} from '../domain/refresh.mts';
import type { StatusReport } from '../domain/report.mts';
import type { StoryScenarios } from './read-stories.mts';
import { factsOf } from './resolve-plans.mts';

/*
 * `refresh`'s own pieces: the stories as a snapshot to compare across an import (each
 * scenario with the namespaces it was classified into then), the refresh report over the
 * changes and the compile's status, and the variants a refresh's proposals are for.
 */

export const storySnapshots = (
  stories: readonly StoryScenarios[],
  classify: (facts: ScenarioFacts) => Classification,
): StorySnapshot[] =>
  stories.map((story) => ({
    id: story.entry.id,
    area: story.entry.area,
    hash: story.entry.hash,
    scenarios: story.scenarios.map((scenario) => ({
      key: flowName(story.entry.id, scenario.slug),
      hash: scenario.hash,
      namespaces: classify(factsOf(story, scenario)).namespaces,
    })),
  }));

export const refreshReport = (
  where: { readonly from: string | null; readonly to: string },
  changes: Changes,
  status: StatusReport,
): RefreshReport => {
  const fresh = freshKeys(changes);
  return {
    ...where,
    changes,
    review: status.review,
    unclassified: changes.scenarios
      .filter((item) => fresh.has(item.key) && item.namespaces.includes(UNCLASSIFIED))
      .map((item) => item.key),
  };
};

/** The variants of the scenarios the refresh added or changed. */
export const freshOutcomes = (
  outcomes: readonly ScenarioOutcome[],
  changes: Changes,
): ScenarioOutcome[] => {
  const fresh = freshKeys(changes);
  return outcomes.filter((outcome) => fresh.has(flowName(outcome.storyId, outcome.slug)));
};
