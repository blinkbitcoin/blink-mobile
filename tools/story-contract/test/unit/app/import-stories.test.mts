import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type ImportOptions, importStories } from '../../../src/app/import-stories.mts';
import { type ErrorCode, StoryContractError } from '../../../src/domain/errors.mts';
import type { SourceSnapshot } from '../../../src/domain/source.mts';
import { toBytes } from '../../../src/domain/text.mts';
import type { Availability, StorySource } from '../../../src/ports/story-source.mts';
import { planDeps } from '../../support/deps.mts';
import {
  FIXTURE_SHA,
  fixtureSnapshot,
  type MemoryFileSystem,
  memoryFileSystem,
} from '../../support/fakes.mts';

const NEWER = 'f'.repeat(40);

type FakeSource = StorySource & { readonly resolved: string[]; readonly fetched: string[] };

const fakeSource = (
  snapshot: SourceSnapshot,
  heads: Record<string, string> = {},
  availability: Availability = { ok: true },
): FakeSource => {
  const resolved: string[] = [];
  const fetched: string[] = [];
  return {
    name: snapshot.repo,
    resolved,
    fetched,
    availability: async () => availability,
    resolve: async (ref) => {
      resolved.push(ref);
      return heads[ref] ?? FIXTURE_SHA;
    },
    fetch: async (sha) => {
      fetched.push(sha);
      return { ...snapshot, sha };
    },
  };
};

const options = (overrides: Partial<ImportOptions> = {}): ImportOptions => ({
  outputDir: '/out',
  ref: null,
  defaultRef: 'main',
  check: false,
  skipUnavailable: false,
  shotsLimitBytes: 30_000_000,
  ...overrides,
});

const failsWith = (code: ErrorCode) => (error: unknown) =>
  error instanceof StoryContractError && error.code === code;

const run = (fs: MemoryFileSystem, source: FakeSource, overrides: Partial<ImportOptions> = {}) =>
  importStories({ ...planDeps(), source, fs }, options(overrides));

describe('importStories', async () => {
  const snapshot = await fixtureSnapshot();

  it('imports the default ref and writes the tree', async () => {
    const fs = memoryFileSystem({ '/out/story-contract.config.mts': 'kept' });
    const source = fakeSource(snapshot);
    const result = await run(fs, source);
    assert.equal(result.kind, 'written');
    assert.deepEqual(source.resolved, ['main']);
    assert.deepEqual(source.fetched, [FIXTURE_SHA]);
    assert.ok(fs.files.has('/out/index.json'));
    assert.ok(fs.files.has('/out/story-contract.config.mts'));
    assert.ok(result.kind === 'written' && result.summary.stories === 28 && result.newer === null);
  });

  it('changes nothing on a re-run, and removes what upstream dropped', async () => {
    const fs = memoryFileSystem();
    const source = fakeSource(snapshot);
    await run(fs, source);
    fs.files.set('/out/send/send-999.feature', toBytes('gone upstream'));
    const again = await run(fs, source);
    assert.ok(again.kind === 'written');
    assert.deepEqual(again.diff.changed, []);
    assert.deepEqual(again.diff.removed, ['send/send-999.feature']);
    assert.ok(!fs.files.has('/out/send/send-999.feature'));
  });

  it('imports an explicit ref', async () => {
    const source = fakeSource(snapshot, { v1: NEWER });
    const result = await run(memoryFileSystem(), source, { ref: 'v1' });
    assert.ok(result.kind === 'written' && result.ref === 'v1' && result.sha === NEWER);
  });

  it('checks against the pinned commit and says when the ref has moved on', async () => {
    const fs = memoryFileSystem();
    await run(fs, fakeSource(snapshot));
    const before = new Map(fs.files);
    const moved = fakeSource(snapshot, { main: NEWER });
    const result = await run(fs, moved, { check: true });
    assert.ok(result.kind === 'checked' && result.sha === FIXTURE_SHA && result.newer === NEWER);
    assert.deepEqual(moved.fetched, [FIXTURE_SHA]);
    assert.deepEqual(fs.files, before);

    const current = await run(fs, fakeSource(snapshot), { check: true });
    assert.ok(current.kind === 'checked' && current.newer === null);
  });

  it('checks an explicit ref without asking where the default ref is', async () => {
    const fs = memoryFileSystem();
    await run(fs, fakeSource(snapshot));
    const source = fakeSource(snapshot);
    const result = await run(fs, source, { check: true, ref: 'main' });
    assert.ok(result.kind === 'checked' && result.newer === null);
    assert.deepEqual(source.resolved, ['main']);
  });

  it('fails the check on any difference and writes nothing', async () => {
    const fs = memoryFileSystem();
    await run(fs, fakeSource(snapshot));
    fs.files.set('/out/send/send-001.feature', toBytes('edited by hand'));
    fs.files.delete('/out/glossary.md');
    fs.files.set('/out/send/send-999.feature', toBytes('not upstream'));
    await assert.rejects(run(fs, fakeSource(snapshot), { check: true }), (error: unknown) => {
      const message = (error as Error).message;
      return (
        failsWith('drift')(error) &&
        message.includes('differs or missing: send/send-001.feature') &&
        message.includes('differs or missing: glossary.md') &&
        message.includes('not upstream: send/send-999.feature')
      );
    });
    assert.equal(
      fs.files.get('/out/send/send-001.feature')?.toString(),
      toBytes('edited by hand').toString(),
    );
  });

  it('lists at most twenty differences', async () => {
    const fs = memoryFileSystem();
    await rejectsDrift(
      run(fs, fakeSource(snapshot), { check: true, ref: 'main' }),
      /… and \d+ more$/,
    );
  });

  it('fails a check with nothing imported', async () => {
    await assert.rejects(
      run(memoryFileSystem(), fakeSource(snapshot), { check: true }),
      failsWith('not-imported'),
    );
  });

  it('skips when asked to and the source cannot be reached', async () => {
    const fs = memoryFileSystem();
    const source = fakeSource(snapshot, {}, { ok: false, reason: 'gh is signed out' });
    assert.deepEqual(await run(fs, source, { skipUnavailable: true, check: true }), {
      kind: 'skipped',
      reason: 'gh is signed out',
    });
    assert.deepEqual(source.fetched, []);
    const reachable = await run(fs, fakeSource(snapshot), { skipUnavailable: true });
    assert.equal(reachable.kind, 'written');
  });
});

const rejectsDrift = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) =>
      error instanceof StoryContractError && error.code === 'drift' && pattern.test(error.message),
  );
