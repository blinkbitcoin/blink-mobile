import type { NoShot } from './shots.mts';
import type { Story } from './story.mts';
import { slugify } from './text.mts';

/** What upstream knows about a story beyond its text: its screenshots, or why it has none. */
export type StoryAnnotations = {
  readonly shots: readonly string[];
  readonly noShot: NoShot | null;
};

const tag = (name: string, value?: string): string =>
  value === undefined ? `@${name}` : `@${name}:${value}`;

const metadataTag = ([key, value]: [string, string | true]): string =>
  value === true ? tag(key) : tag(key, slugify(value));

const present = <T,>(value: T | null, render: (value: T) => string): string[] =>
  value === null ? [] : [render(value)];

/** The Gherkin tags of a story, in a fixed order, so a story's file only changes with it. */
/** What tags are made of; a Story and a manifest entry both have it. */
export type Taggable = Pick<Story, 'id' | 'area' | 'group' | 'metadata'>;

export const storyTags = (story: Taggable, annotations: StoryAnnotations): string[] => [
  tag('id', story.id),
  tag('area', story.area),
  ...present(story.group, (group) => tag('group', group.slug)),
  ...Object.entries(story.metadata).map(metadataTag),
  ...(annotations.shots.length > 0 ? [tag('shot', story.id)] : []),
  ...present(annotations.noShot, (noShot) => tag('no-shot', slugify(noShot.kind))),
];
