import { fail } from './errors.mts';
import type { ManifestEntry } from './manifest.mts';
import type { Story } from './story.mts';

const where = (story: Story): string => `${story.origin.file}:${story.origin.line}`;

export const assertUniqueIds = (stories: readonly Story[]): void => {
  const seen = new Map<string, Story>();
  for (const story of stories) {
    const first = seen.get(story.id);
    if (first)
      fail('duplicate-id', `${story.id} appears twice: ${where(first)} and ${where(story)}`);
    seen.set(story.id, story);
  }
};

export type ImportSummary = {
  readonly stories: number;
  readonly scenarios: number;
  readonly multiScenario: number;
  readonly areas: Readonly<Record<string, number>>;
};

const countBy = (values: readonly string[]): Record<string, number> =>
  values.reduce<Record<string, number>>((counts, value) => {
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});

export const summarize = (entries: readonly ManifestEntry[]): ImportSummary => ({
  stories: entries.length,
  scenarios: entries.reduce((total, entry) => total + entry.scenarios.length, 0),
  multiScenario: entries.filter((entry) => entry.scenarios.length > 1).length,
  areas: countBy(entries.map((entry) => entry.area)),
});
