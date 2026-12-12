import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startCoverageCollector } from '../../../src/app/collect-coverage.mts';
import { coverageStore } from '../../../src/app/coverage-store.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toText } from '../../../src/domain/text.mts';
import { countersOf, mapsOf } from '../../support/coverage.mts';
import { memoryFileSystem, recordingLogger } from '../../support/fakes.mts';

const RAW = '/repo/.cache/coverage';
/** A wait that is over at once: the app has sent all it will. */
const NO_WAIT = async () => {};

/** Before a wait has begun, there is nothing to end. */
const NO_RELEASE = () => {};

const json = (bytes: Uint8Array | undefined) => JSON.parse(toText(bytes ?? new Uint8Array()));

describe('startCoverageCollector', () => {
  it('clears what an earlier run left', async () => {
    const fs = memoryFileSystem({ [`${RAW}/sessions/old.json`]: '{}', '/repo/keep.txt': 'x' });
    await startCoverageCollector(coverageStore(fs, RAW), recordingLogger(), NO_WAIT);
    assert.deepEqual([...fs.files.keys()], ['/repo/keep.txt']);
  });

  it('asks for the maps it lacks, keeps them, and counts a file once it has them', async () => {
    const fs = memoryFileSystem();
    const logger = recordingLogger();
    const collector = await startCoverageCollector(coverageStore(fs, RAW), logger, NO_WAIT);
    const counters = countersOf([1, 0], [1]);

    assert.deepEqual(await collector.coverage({ session: 's1', files: { h1: counters } }), {
      need: ['h1'],
    });
    assert.deepEqual(json(fs.files.get(`${RAW}/sessions/s1.json`)), {
      session: 's1',
      story: null,
      phase: 'setup',
      seq: 0,
      files: {},
      start: null,
    });

    assert.deepEqual(await collector.story({ story: 'custodial/send/send-001--pay' }), {
      story: 'custodial/send/send-001--pay',
      phase: 'setup',
    });
    assert.deepEqual(logger.lines.at(-1), [
      'info',
      'coverage: story custodial/send/send-001--pay (setup)',
    ]);

    const maps = mapsOf('/app/a.ts');
    const answer = await collector.coverage({
      session: 's1',
      files: { h1: { ...counters, ...maps } },
    });
    assert.deepEqual(answer, { need: [] });
    assert.deepEqual(json(fs.files.get(`${RAW}/maps/h1.json`)), maps);
    assert.deepEqual(json(fs.files.get(`${RAW}/sessions/s1.json`)), {
      session: 's1',
      story: 'custodial/send/send-001--pay',
      phase: 'setup',
      seq: 0,
      files: { h1: counters },
      start: null,
    });

    // Maps it has are kept as first sent.
    await collector.coverage({
      session: 's2',
      files: { h1: { ...counters, ...mapsOf('/app/other.ts') } },
    });
    assert.deepEqual(json(fs.files.get(`${RAW}/maps/h1.json`)), maps);
  });

  it('puts a session in the steps once it sends during them, for as long as its story runs', async () => {
    const fs = memoryFileSystem();
    const collector = await startCoverageCollector(
      coverageStore(fs, RAW),
      recordingLogger(),
      NO_WAIT,
    );
    const send = (session: string) => collector.coverage({ session, files: {} });
    const record = (session: string) => json(fs.files.get(`${RAW}/sessions/${session}.json`));

    await collector.story({ story: 'a', phase: 'setup' });
    await send('login');
    await send('app');
    await collector.story({ story: 'a', phase: 'steps' });
    await send('app');
    assert.deepEqual([record('login').phase, record('login').seq], ['setup', 0]);
    assert.deepEqual([record('app').phase, record('app').seq], ['steps', 1]);

    await collector.story({ story: 'b', phase: 'setup' });
    await send('app');
    assert.deepEqual(
      [record('app').story, record('app').phase, record('app').seq],
      ['b', 'setup', 1],
    );
  });

  it('keeps a session’s starting state when the steps begin, once the app sent what setup ran', async () => {
    const fs = memoryFileSystem();
    const waits: number[] = [];
    let release = NO_RELEASE;
    const wait = (ms: number) => {
      waits.push(ms);
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const collector = await startCoverageCollector(coverageStore(fs, RAW), recordingLogger(), wait);
    const maps = mapsOf('/app/a.ts');
    const send = (session: string, s: [number, number]) =>
      collector.coverage({ session, files: { h1: { ...countersOf(s, [1]), ...maps } } });
    const record = (session: string) => json(fs.files.get(`${RAW}/sessions/${session}.json`));

    await collector.story({ story: 'a', phase: 'setup' });
    await send('app', [1, 0]);
    const steps = collector.story({ story: 'a', phase: 'steps' });
    await send('app', [2, 0]);
    await steps;
    assert.deepEqual(waits, [3000]);
    assert.deepEqual(record('app').start, { h1: countersOf([2, 0], [1]) });
    await send('app', [3, 1]);
    assert.deepEqual(record('app').start, { h1: countersOf([2, 0], [1]) });
    assert.deepEqual(record('app').files, { h1: countersOf([3, 1], [1]) });

    // A session that begins during the steps has no starting state.
    await send('relaunched', [1, 1]);
    assert.equal(record('relaunched').start, null);

    // At the end, it waits for what the last steps ran; the session stays in the steps.
    const ending = collector.story({ story: 'a', phase: 'end' });
    await send('app', [4, 1]);
    await ending;
    assert.deepEqual(waits, [3000, 3000]);
    assert.equal(record('app').phase, 'steps');

    // When the app sends nothing more, the wait ends it.
    await collector.story({ story: 'b', phase: 'setup' });
    await send('next', [1, 0]);
    const quiet = collector.story({ story: 'b', phase: 'steps' });
    release();
    await quiet;
    assert.deepEqual(record('next').start, { h1: countersOf([1, 0], [1]) });
    assert.equal(record('app').story, 'a');
  });

  it('refuses a story marker without a story, or with a phase it does not know', async () => {
    const collector = await startCoverageCollector(
      coverageStore(memoryFileSystem(), RAW),
      recordingLogger(),
      NO_WAIT,
    );
    for (const body of [
      null,
      {},
      { story: '' },
      { story: 'x'.repeat(301) },
      { story: 'a', phase: 'done' },
    ])
      await assert.rejects(
        collector.story(body),
        (error: unknown) => error instanceof StoryContractError && error.code === 'fixture',
      );
  });
});

describe('coverageStore', () => {
  it('loads every file’s maps and every session it wrote, and nothing else', async () => {
    const fs = memoryFileSystem({ [`${RAW}/notes.txt`]: 'x' });
    const store = coverageStore(fs, RAW);
    await store.saveMaps('h1', mapsOf('/app/a.ts'));
    const session = {
      session: 's1',
      story: 'x',
      phase: 'steps',
      seq: 0,
      files: {},
      start: null,
    } as const;
    await store.saveSession(session);
    const loaded = await store.load();
    assert.deepEqual(loaded.maps, new Map([['h1', mapsOf('/app/a.ts')]]));
    assert.deepEqual(loaded.sessions, [session]);
  });
});
