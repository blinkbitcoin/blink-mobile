import { fail } from './errors.mts';
import { featurePath } from './layout.mts';
import type { NoShot } from './shots.mts';
import {
  type ParsedFeature,
  type Story,
  type StoryGroup,
  type StoryMetadata,
  storyHash,
} from './story.mts';
import type { StoryAnnotations } from './tags.mts';

export type ManifestEntry = {
  readonly id: string;
  readonly area: string;
  readonly group: StoryGroup | null;
  readonly title: string;
  readonly file: string;
  readonly metadata: StoryMetadata;
  /** The story's own tags, those its Feature carries upstream, after the import's own. */
  readonly tags: readonly string[];
  readonly scenarios: readonly { readonly name: string; readonly hash: string }[];
  readonly hash: string;
  readonly shots: readonly string[];
  readonly noShot: NoShot | null;
  /** Reserved for the design export a story is checked against (Figma/SVG); null for now. */
  readonly design: null;
};

export type ManifestInput = {
  readonly story: Story;
  readonly feature: ParsedFeature;
  readonly annotations: StoryAnnotations;
  readonly shotLink: (name: string) => string;
  /** The story's own Feature tags. */
  readonly tags: readonly string[];
};

export const manifestEntry = ({
  story,
  feature,
  annotations,
  shotLink,
  tags,
}: ManifestInput): ManifestEntry => ({
  id: story.id,
  area: story.area,
  group: story.group,
  title: story.title,
  file: featurePath(story),
  metadata: story.metadata,
  tags,
  scenarios: feature.scenarios.map(({ name, hash }) => ({ name, hash })),
  hash: storyHash(story),
  shots: annotations.shots.map(shotLink),
  noShot: annotations.noShot,
  design: null,
});

/** JSON as every generated file writes it: two-space indent and a final newline. */
export const renderJson = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export const renderManifest = (entries: readonly ManifestEntry[]): string =>
  renderJson({ formatVersion: 1, stories: entries });

/** The entries of an index.json; only its shape is checked, its content is verify's job. */
export const parseManifest = (text: string): readonly ManifestEntry[] => {
  const { stories } = JSON.parse(text) as { stories?: unknown };
  return Array.isArray(stories)
    ? (stories as ManifestEntry[])
    : fail('inconsistent', 'index.json has no "stories" list');
};
