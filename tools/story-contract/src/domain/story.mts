import { contentHash } from './hash.mts';

export type StoryGroup = { readonly name: string; readonly slug: string };

/** The `_Key_` and `_Key: value_` lines under a story heading, keyed by the slug of Key. */
export type StoryMetadata = Readonly<Record<string, string | true>>;

/** One user story as its author wrote it: prose plus one Gherkin block, kept verbatim. */
export type Story = {
  readonly id: string;
  readonly area: string;
  readonly title: string;
  readonly group: StoryGroup | null;
  readonly metadata: StoryMetadata;
  readonly prose: readonly string[];
  readonly gherkin: readonly string[];
  readonly origin: { readonly file: string; readonly line: number };
};

export type AreaDocument = {
  readonly area: string;
  readonly title: string;
  readonly stories: readonly Story[];
};

export type Step = { readonly keyword: string; readonly text: string };

export type Scenario = {
  readonly name: string;
  readonly steps: readonly Step[];
  readonly hash: string;
};

/** What a Gherkin parser reads back from a feature file. */
export type ParsedFeature = {
  readonly name: string;
  readonly tags: readonly string[];
  readonly scenarios: readonly Scenario[];
};

export const scenarioHash = (name: string, steps: readonly Step[]): string =>
  contentHash([name, ...steps.map((step) => `${step.keyword} ${step.text}`)].join('\n'));

/** The hash of what the author wrote; it ignores where the story came from and its shots. */
export const storyHash = (story: Story): string =>
  contentHash([story.title, ...story.prose, ...story.gherkin].join('\n'));
