import { fail } from '../domain/errors.mts';
import { featurePath, LAYOUT, shotPath, upstreamPath } from '../domain/layout.mts';
import {
  type ManifestEntry,
  manifestEntry,
  renderJson,
  renderManifest,
} from '../domain/manifest.mts';
import {
  parseNoShots,
  planShots,
  type ShotMode,
  type ShotPlan,
  shotsByStory,
} from '../domain/shots.mts';
import type { SourceRecord, SourceSnapshot } from '../domain/source.mts';
import { assertUniqueIds } from '../domain/stories.mts';
import type { Story } from '../domain/story.mts';
import { type StoryAnnotations, storyTags } from '../domain/tags.mts';
import { sameStrings, toBytes, toText } from '../domain/text.mts';
import type { OutputFile } from '../domain/tree.mts';
import type { FeatureParser } from '../ports/feature-parser.mts';
import type { StoryParser } from '../ports/story-parser.mts';
import type { StoryWriter } from '../ports/story-writer.mts';

export type PlanDeps = {
  readonly parser: StoryParser;
  readonly writer: StoryWriter;
  readonly features: FeatureParser;
};

export type PlanSettings = { readonly ref: string; readonly shotsLimitBytes: number };

/** Every file an import writes, and what they hold. */
export type ImportPlan = {
  readonly files: readonly OutputFile[];
  readonly entries: readonly ManifestEntry[];
  readonly shots: ShotPlan;
};

type StoryContext = {
  readonly snapshot: SourceSnapshot;
  readonly annotate: (id: string) => StoryAnnotations;
  readonly shotLink: (name: string) => string;
};

const SHOT_LINKS: Readonly<
  Record<ShotMode, (snapshot: SourceSnapshot) => (name: string) => string>
> = {
  copy: () => shotPath,
  link: (snapshot) => (name) => `${snapshot.browseUrl}/${LAYOUT.shots}/${name}`,
};

const annotator = (snapshot: SourceSnapshot): ((id: string) => StoryAnnotations) => {
  const shots = shotsByStory(snapshot.shots);
  const noShots = parseNoShots(toText(snapshot.noShots.bytes));
  return (id) => ({ shots: shots.get(id) ?? [], noShot: noShots.get(id) ?? null });
};

/**
 * Renders a story, then reads it back with the Gherkin parser to prove the file is sound: it
 * has the import's tags, then the story's own (those its Feature carries upstream), and its
 * scenarios.
 */
const renderStory = (deps: PlanDeps, story: Story, context: StoryContext) => {
  const { snapshot, annotate, shotLink } = context;
  const annotations = annotate(story.id);
  const tags = storyTags(story, annotations);
  const path = featurePath(story);
  const own = deps.features.parse(path, story.gherkin.join('\n')).tags;
  const text = deps.writer.render(story, {
    repo: snapshot.repo,
    path: snapshot.path,
    tags,
  });
  const feature = deps.features.parse(path, text);
  if (!sameStrings(feature.tags, [...tags, ...own]) || feature.scenarios.length === 0) {
    fail(
      'invalid-feature',
      `${path}: reads back with tags ${feature.tags.join(' ')} and ${feature.scenarios.length} scenarios`,
    );
  }
  return {
    file: { path, bytes: toBytes(text) },
    entry: manifestEntry({ story, feature, annotations, shotLink, tags: own }),
  };
};

const sourceRecord = (
  snapshot: SourceSnapshot,
  settings: PlanSettings,
  shots: ShotPlan,
): SourceRecord => ({
  repo: snapshot.repo,
  ref: settings.ref,
  sha: snapshot.sha,
  path: snapshot.path,
  files: [...snapshot.areas, snapshot.glossary, snapshot.noShots, snapshot.decisions]
    .map((file) => file.name)
    .toSorted(),
  shots,
});

const verbatimFiles = (snapshot: SourceSnapshot, shots: ShotPlan): OutputFile[] => [
  { path: LAYOUT.glossary, bytes: snapshot.glossary.bytes },
  { path: upstreamPath(snapshot.noShots.name), bytes: snapshot.noShots.bytes },
  { path: upstreamPath(snapshot.decisions.name), bytes: snapshot.decisions.bytes },
  ...(shots.mode === 'copy'
    ? snapshot.shots.map((shot) => ({ path: shotPath(shot.name), bytes: shot.bytes }))
    : []),
];

export const planImport = (
  deps: PlanDeps,
  snapshot: SourceSnapshot,
  settings: PlanSettings,
): ImportPlan => {
  const stories = snapshot.areas.flatMap((file) => deps.parser.parse(file).stories);
  assertUniqueIds(stories);
  const shots = planShots(snapshot.shots, settings.shotsLimitBytes);
  const context = {
    snapshot,
    annotate: annotator(snapshot),
    shotLink: SHOT_LINKS[shots.mode](snapshot),
  };
  const rendered = stories.map((story) => renderStory(deps, story, context));
  const entries = rendered.map(({ entry }) => entry);
  const files: OutputFile[] = [
    ...rendered.map(({ file }) => file),
    { path: LAYOUT.index, bytes: toBytes(renderManifest(entries)) },
    { path: LAYOUT.source, bytes: toBytes(renderJson(sourceRecord(snapshot, settings, shots))) },
    ...verbatimFiles(snapshot, shots),
  ];
  return { files, entries, shots };
};
