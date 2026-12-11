import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifySource,
  githubMarkdownSource,
} from '../../../src/adapters/github-markdown-source.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes } from '../../../src/domain/text.mts';
import {
  failed,
  fixtureFiles,
  fixtureGh,
  memoryFileSystem,
  ok,
  scriptedRunner,
} from '../../support/fakes.mts';

const isSource = (error: unknown) => error instanceof StoryContractError && error.code === 'source';

const file = (name: string) => ({ name, bytes: toBytes(name) });

const source = (runner = scriptedRunner(() => ok()), fs = memoryFileSystem()) =>
  githubMarkdownSource({ repo: 'o/r', path: 'docs/user_stories', runner, fs });

describe('classifySource', () => {
  const required = [file('glossary.md'), file('no_shots.json'), file('decisions.json')];

  it('sorts areas, pages, metadata, shots and the rest', () => {
    const snapshot = classifySource(
      [
        ...required,
        file('send.md'),
        file('structure.md'),
        file('terms/privacy.md'),
        file('shots/send-001-1.webp'),
        file('shots/.gitkeep'),
        file('notes.txt'),
      ],
      ['structure.md'],
    );
    assert.deepEqual(
      snapshot.areas.map((area) => area.name),
      ['send.md'],
    );
    assert.equal(snapshot.glossary.name, 'glossary.md');
    assert.equal(snapshot.noShots.name, 'no_shots.json');
    assert.equal(snapshot.decisions.name, 'decisions.json');
    assert.deepEqual(
      snapshot.shots.map((shot) => shot.name),
      ['send-001-1.webp'],
    );
  });

  it('fails when a required file is missing', () => {
    for (const missing of required) {
      assert.throws(
        () =>
          classifySource(
            required.filter((entry) => entry !== missing),
            [],
          ),
        isSource,
      );
    }
  });
});

describe('GitHubMarkdownSource', () => {
  it('is available when gh can read the repository', async () => {
    const runner = scriptedRunner(() => ok('o/r\n'));
    assert.deepEqual(await source(runner).availability(), { ok: true });
    assert.deepEqual(runner.calls, [
      {
        command: 'gh',
        args: [
          'api',
          'graphql',
          '-f',
          'query=query{repository(owner:"o",name:"r"){nameWithOwner}}',
          '--jq',
          '.data.repository.nameWithOwner',
        ],
      },
    ]);
  });

  it('says why it is unavailable', async () => {
    const missing = await source(
      scriptedRunner(() => failed('spawn gh ENOENT', 127)),
    ).availability();
    assert.deepEqual(missing, {
      ok: false,
      reason: 'cannot read o/r through gh: the gh CLI is not installed',
    });
    const signedOut = await source(
      scriptedRunner(() => failed('HTTP 401: Bad credentials\nmore')),
    ).availability();
    assert.deepEqual(signedOut, {
      ok: false,
      reason: 'cannot read o/r through gh: HTTP 401: Bad credentials',
    });
  });

  it('resolves a ref to its commit sha', async () => {
    const sha = 'b'.repeat(40);
    const runner = scriptedRunner(() => ok(`${sha}\n`));
    assert.equal(await source(runner).resolve('main'), sha);
    assert.deepEqual(runner.calls[0]?.args, ['api', 'repos/o/r/commits/main', '--jq', '.sha']);
  });

  it('fails on a ref gh cannot resolve, or that is no sha', async () => {
    await assert.rejects(
      source(scriptedRunner(() => failed('HTTP 422: No commit found'))).resolve('nope'),
      (error: unknown) => isSource(error) && (error as Error).message.includes('HTTP 422'),
    );
    await assert.rejects(source(scriptedRunner(() => ok('not-a-sha\n'))).resolve('main'), isSource);
  });

  it('clones the commit, reads the stories and deletes the clone', async () => {
    const fs = memoryFileSystem();
    const gh = fixtureGh(fs, await fixtureFiles());
    const snapshot = await source(gh, fs).fetch('c'.repeat(40));
    assert.deepEqual(gh.calls[0]?.args, [
      'repo',
      'clone',
      'o/r',
      '/tmp/story-contract-1/checkout',
      '--',
      '--revision',
      'c'.repeat(40),
      '--depth',
      '1',
      '--quiet',
      '--config',
      'advice.detachedHead=false',
    ]);
    assert.equal(snapshot.repo, 'o/r');
    assert.equal(
      snapshot.browseUrl,
      `https://github.com/o/r/blob/${'c'.repeat(40)}/docs/user_stories`,
    );
    assert.equal(snapshot.areas.length, 13);
    assert.ok(!snapshot.areas.some((area) => area.name === 'structure.md'));
    assert.ok(snapshot.shots.length > 0);
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-1']);
    assert.equal(fs.files.size, 0);
  });

  it('takes the pages it is given', async () => {
    const fs = memoryFileSystem();
    const options = {
      repo: 'o/r',
      path: 'docs/user_stories',
      pages: ['structure.md', 'send.md'],
      fs,
    };
    const snapshot = await githubMarkdownSource({
      ...options,
      runner: fixtureGh(fs, await fixtureFiles()),
    }).fetch('c'.repeat(40));
    assert.ok(!snapshot.areas.some((area) => area.name === 'send.md'));
  });

  it('deletes the clone when the clone or a read fails', async () => {
    const fs = memoryFileSystem();
    await assert.rejects(
      source(
        scriptedRunner(() => failed('fatal: no such commit')),
        fs,
      ).fetch('d'.repeat(40)),
      isSource,
    );
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-1']);

    const vanishing = memoryFileSystem();
    const runner = scriptedRunner(({ args }) => {
      vanishing.files.set(`${args[3]}/docs/user_stories/glossary.md`, toBytes('x'));
      return ok();
    });
    const reading = { ...vanishing, read: async () => null };
    await assert.rejects(
      source(runner, reading).fetch('d'.repeat(40)),
      (error: unknown) => isSource(error) && (error as Error).message.includes('vanished'),
    );
  });
});
