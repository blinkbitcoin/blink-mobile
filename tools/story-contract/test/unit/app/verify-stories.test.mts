import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { importStories } from '../../../src/app/import-stories.mts';
import { verifyStories } from '../../../src/app/verify-stories.mts';
import { type ErrorCode, StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes } from '../../../src/domain/text.mts';
import { planDeps } from '../../support/deps.mts';
import {
  FIXTURE_SHA,
  fixtureSnapshot,
  type MemoryFileSystem,
  memoryFileSystem,
} from '../../support/fakes.mts';

const imported = async (): Promise<MemoryFileSystem> => {
  const fs = memoryFileSystem();
  const snapshot = await fixtureSnapshot();
  const source = {
    name: snapshot.repo,
    availability: async () => ({ ok: true }) as const,
    resolve: async () => FIXTURE_SHA,
    fetch: async () => snapshot,
  };
  const options = {
    outputDir: '/out',
    ref: null,
    defaultRef: 'main',
    check: false,
    skipUnavailable: false,
    shotsLimitBytes: 30_000_000,
  };
  await importStories({ ...planDeps(), source, fs }, options);
  return fs;
};

const verify = (fs: MemoryFileSystem) => verifyStories({ fs, features: gherkinParser() }, '/out');

const rejectsWith =
  (code: ErrorCode, ...fragments: string[]) =>
  (error: unknown) =>
    error instanceof StoryContractError &&
    error.code === code &&
    fragments.every((fragment) => error.message.includes(fragment));

describe('verifyStories', () => {
  it('passes a freshly imported tree and counts it', async () => {
    const fs = await imported();
    const result = await verify(fs);
    assert.equal(result.stories, 28);
    assert.equal(result.scenarios, 32);
    assert.equal(result.files, fs.files.size);
  });

  it('reports every problem at once: unparsable, edited, missing and stray', async () => {
    const fs = await imported();
    const [first, second, third] = [...fs.files.keys()].filter((path) => path.endsWith('.feature'));
    fs.files.set(first ?? '', toBytes('not gherkin at all\n'));
    const edited = new TextDecoder().decode(fs.files.get(second ?? '')).replace(/@id:\S+ /, '');
    fs.files.set(second ?? '', toBytes(edited));
    fs.files.delete(third ?? '');
    fs.files.set('/out/send/send-999.feature', toBytes('Feature: stray\n'));
    await assert.rejects(
      verify(fs),
      rejectsWith(
        'inconsistent',
        `missing: ${third?.slice(5)}`,
        'not in index.json: send/send-999.feature',
        `${first?.slice(5)}: `,
        `${second?.slice(5)}: tags`,
      ),
    );
  });

  it('fails a tree with nothing imported', async () => {
    await assert.rejects(verify(memoryFileSystem()), rejectsWith('not-imported'));
  });

  it('lets an unexpected error through', async () => {
    const fs = await imported();
    const broken = {
      fs,
      features: {
        parse: () => {
          throw new Error('parser crashed');
        },
      },
    };
    await assert.rejects(verifyStories(broken, '/out'), /parser crashed/);
  });
});
