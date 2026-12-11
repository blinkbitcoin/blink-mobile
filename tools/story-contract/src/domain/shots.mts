import { fail } from './errors.mts';
import type { SourceFile } from './source.mts';

/** Why upstream has no screenshot of a story, from its no_shots.json. */
export type NoShot = { readonly kind: string; readonly reason: string };

export type ShotMode = 'copy' | 'link';

/** Whether the shots are copied in or linked to upstream, and what decided it. */
export type ShotPlan = {
  readonly mode: ShotMode;
  readonly count: number;
  readonly bytes: number;
  readonly limitBytes: number;
};

const SHOT_NAME = /^(?<id>[a-z][a-z0-9]*-\d+)-\d+\.[a-z]+$/;

export const planShots = (shots: readonly SourceFile[], limitBytes: number): ShotPlan => {
  const bytes = shots.reduce((total, shot) => total + shot.bytes.length, 0);
  return { mode: bytes < limitBytes ? 'copy' : 'link', count: shots.length, bytes, limitBytes };
};

/** The shot file names of each story, in name order; files of no story are left out. */
export const shotsByStory = (shots: readonly SourceFile[]): ReadonlyMap<string, string[]> => {
  const byStory = new Map<string, string[]>();
  const names = shots.map((shot) => shot.name).toSorted();
  for (const name of names) {
    const id = SHOT_NAME.exec(name)?.groups?.id;
    if (id) byStory.set(id, [...(byStory.get(id) ?? []), name]);
  }
  return byStory;
};

type NoShotsFile = { stories?: Record<string, Partial<NoShot>> };

const toNoShot = (id: string, { kind, reason }: Partial<NoShot>): NoShot => {
  if (typeof kind !== 'string' || typeof reason !== 'string') {
    return fail('source', `no_shots.json: ${id} needs a string kind and reason`);
  }
  return { kind, reason };
};

export const parseNoShots = (text: string): ReadonlyMap<string, NoShot> => {
  const { stories } = JSON.parse(text) as NoShotsFile;
  if (typeof stories !== 'object' || stories === null) {
    return fail('source', 'no_shots.json: expected a "stories" object');
  }
  return new Map(Object.entries(stories).map(([id, entry]) => [id, toNoShot(id, entry)]));
};
