import {
  type Counters,
  type CoveragePost,
  PHASES,
  type Phase,
  parseCoveragePost,
  type SessionRecord,
} from '../domain/coverage.mts';
import { fail } from '../domain/errors.mts';
import type { FixtureResult } from '../ports/fixture-handlers.mts';
import type { Logger } from '../ports/logger.mts';
import type { CoverageStore } from './coverage-store.mts';

/*
 * The fixture service's coverage side. Each flow says which story it is right after it
 * launches the app (`POST /story`, phase `setup`), and again once its setup is done (phase
 * `steps`); the app sends its counters while it runs (`POST /coverage`). A session belongs
 * to the story that started last before it sent: a flow launches the app afresh, ending the
 * previous flow's session, before it says which story it is. A session that sends during the
 * steps is in the steps for good.
 *
 * When the steps begin, the service waits for the app to send what its setup ran (it sends
 * every two seconds when anything ran; the flow waits on the answer), then keeps each of the
 * story's sessions' counters as its starting state, which the steps' own coverage is counted
 * from. At the flow's end it waits the same way for what the last steps ran, before the next
 * flow's launch ends the app. Counters only count once the service has the file's maps; it answers which maps it
 * still needs, and the app sends them next time.
 */

export type CoverageCollector = {
  story(body: unknown): Promise<FixtureResult>;
  coverage(body: unknown): Promise<FixtureResult>;
};

/** Settles after the given milliseconds. */
export type Wait = (ms: number) => Promise<void>;

/** Longer than the app waits between sends, so a setup's last counters are in. */
export const SETTLE_MS = 3000;

const STORY_MAX = 300;

type Marker = { readonly story: string; readonly phase: Phase };

const markerOf = (body: unknown): Marker => {
  const { story, phase = 'setup' } = (body ?? {}) as { story?: unknown; phase?: unknown };
  if (typeof story !== 'string' || story === '' || story.length > STORY_MAX)
    fail('fixture', 'a story marker names its story: { "story": …, "phase": "setup" | … }');
  return (PHASES as readonly unknown[]).includes(phase)
    ? { story: story as string, phase: phase as Phase }
    : fail(
        'fixture',
        `a story marker's phase is setup, steps or end, not ${JSON.stringify(phase)}`,
      );
};

/** Whether a session already sent during the steps of the story now running. */
const stillInSteps = (before: SessionRecord | undefined, story: string | null): boolean =>
  before !== undefined && before.phase === 'steps' && before.story === story;

type Sent = { readonly post: CoveragePost; readonly files: Readonly<Record<string, Counters>> };

/** The session's record after one more post, in the story and phase now running. */
const recordAfter = (
  before: SessionRecord | undefined,
  now: Marker | null,
  { post, files, seq }: Sent & { readonly seq: number },
): SessionRecord => {
  const story = now === null ? null : now.story;
  const steps = (now !== null && now.phase !== 'setup') || stillInSteps(before, story);
  return {
    session: post.session,
    story,
    phase: steps ? 'steps' : 'setup',
    seq: before === undefined ? seq : before.seq,
    files,
    start: before?.story === story ? before.start : null,
  };
};

/** The maps the service has, by hash: it keeps each the first time the app sends it. */
const mapKeeper = (store: CoverageStore) => {
  const known = new Set<string>();
  return {
    keep: async (post: CoveragePost) => {
      for (const { hash, maps } of post.files)
        if (maps !== null && !known.has(hash)) {
          await store.saveMaps(hash, maps);
          known.add(hash);
        }
    },
    has: (hash: string) => known.has(hash),
  };
};

/** Every session's record, kept as it changes; and the moment a story's steps begin. */
const sessionBook = (store: CoverageStore, wait: Wait) => {
  const records = new Map<string, SessionRecord>();
  let posted = Promise.withResolvers<void>();
  /** Settles once the app sent what it ran, or had nothing to send. */
  const settle = () => Promise.race([posted.promise, wait(SETTLE_MS)]);
  return {
    record: async (sent: Sent, now: Marker | null) => {
      const before = records.get(sent.post.session);
      const record = recordAfter(before, now, { ...sent, seq: records.size });
      records.set(record.session, record);
      await store.saveSession(record);
      posted.resolve();
      posted = Promise.withResolvers<void>();
    },
    settle,
    /** Once the app sent what setup ran, keeps the story's sessions' counters as their start. */
    startSteps: async (story: string) => {
      await settle();
      for (const record of records.values())
        if (record.story === story && record.start === null) {
          const started = { ...record, start: record.files };
          records.set(record.session, started);
          await store.saveSession(started);
        }
    },
  };
};

/** Starts collecting afresh: what an earlier run left is cleared first. */
export const startCoverageCollector = async (
  store: CoverageStore,
  logger: Logger,
  wait: Wait,
): Promise<CoverageCollector> => {
  await store.clear();
  const maps = mapKeeper(store);
  const sessions = sessionBook(store, wait);
  let marker: Marker | null = null;
  return {
    story: async (body) => {
      const next = markerOf(body);
      if (next.phase === 'steps') await sessions.startSteps(next.story);
      if (next.phase === 'end') await sessions.settle();
      marker = next;
      logger.info(`coverage: story ${next.story} (${next.phase})`);
      return next;
    },
    coverage: async (body) => {
      const post = parseCoveragePost(body);
      await maps.keep(post);
      const counted = post.files.filter(({ hash }) => maps.has(hash));
      const files = Object.fromEntries(counted.map(({ hash, counters }) => [hash, counters]));
      await sessions.record({ post, files }, marker);
      return { need: post.files.filter(({ hash }) => !maps.has(hash)).map(({ hash }) => hash) };
    },
  };
};
