import type { Story } from './story.mts';

/** Where an import puts things, relative to the output directory. */
export const LAYOUT = {
  index: 'index.json',
  source: 'source.json',
  glossary: 'glossary.md',
  upstream: 'upstream',
  shots: 'shots',
} as const;

export const featurePath = (story: Pick<Story, 'area' | 'id'>): string =>
  `${story.area}/${story.id}.feature`;

export const upstreamPath = (name: string): string => `${LAYOUT.upstream}/${name}`;

export const shotPath = (name: string): string => `${LAYOUT.shots}/${name}`;

const OWNED = [
  /^[a-z0-9-]+\/[^/]+\.feature$/,
  /^index\.json$/,
  /^source\.json$/,
  /^glossary\.md$/,
  /^upstream\//,
  /^shots\//,
];

/** The files an import writes and may delete; anything else in the directory is left alone. */
export const isImportOwned = (path: string): boolean => OWNED.some((pattern) => pattern.test(path));
