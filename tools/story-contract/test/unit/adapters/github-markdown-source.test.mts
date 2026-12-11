import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifySource,
  githubMarkdownSource,
  pickRef,
} from '../../../src/adapters/github-markdown-source.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes } from '../../../src/domain/text.mts';
import {
  failed,
  fixtureFiles,
  fixtureGit,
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

const AUTH = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];
const URL = 'https://github.com/o/r.git';
const QUIET = { env: { GIT_TERMINAL_PROMPT: '0' } };
const SHA = 'b'.repeat(40);
const NO_SMUDGE = ['-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.process='].concat([
  '-c',
  'filter.lfs.required=false',
]);
const CLONE = ['clone', '--depth', '1', '--quiet', '--config', 'advice.detachedHead=false'];

describe('pickRef', () => {
  const listing = [
    `${'1'.repeat(40)}\trefs/heads/v1`,
    `${'2'.repeat(40)}\trefs/tags/v1`,
    `${'3'.repeat(40)}\trefs/tags/v1^{}`,
    `${'4'.repeat(40)}\trefs/heads/main`,
    `${'5'.repeat(40)}\trefs/heads/feature/main`,
    `${'6'.repeat(40)}\tHEAD`,
    '',
  ].join('\n');

  it('prefers the commit an annotated tag points at, then the tag, then the branch', () => {
    assert.equal(pickRef(listing, 'v1'), '3'.repeat(40));
    assert.equal(pickRef(listing.replace(/.*\^\{\}\n/, ''), 'v1'), '2'.repeat(40));
    assert.equal(pickRef(listing, 'main'), '4'.repeat(40));
    assert.equal(pickRef(listing, 'HEAD'), '6'.repeat(40));
  });

  it('ignores refs that only end in the name', () => {
    assert.equal(pickRef(listing, 'feature'), undefined);
    assert.equal(pickRef('', 'main'), undefined);
  });
});

describe('GitHubMarkdownSource', () => {
  it('is available when git reaches the repository and git-lfs is installed', async () => {
    const runner = scriptedRunner(() => ok());
    assert.deepEqual(await source(runner).availability(), { ok: true });
    assert.deepEqual(runner.calls, [
      { command: 'git', args: [...AUTH, 'ls-remote', '--exit-code', URL, 'HEAD'], options: QUIET },
      { command: 'git', args: [...AUTH, 'lfs', 'version'], options: QUIET },
    ]);
  });

  it('says why it is unavailable', async () => {
    const missing = await source(
      scriptedRunner(() => failed('spawn git ENOENT', 127)),
    ).availability();
    assert.deepEqual(missing, {
      ok: false,
      reason: 'cannot read o/r with git: git is not installed',
    });
    const signedOut = await source(
      scriptedRunner(() => failed("fatal: could not read Username for 'https://github.com'\nmore")),
    ).availability();
    assert.deepEqual(signedOut, {
      ok: false,
      reason: "cannot read o/r with git: fatal: could not read Username for 'https://github.com'",
    });
    const noLfs = await source(
      scriptedRunner(({ args }) =>
        args.includes('lfs') ? failed("'lfs' is not a git command") : ok(),
      ),
    ).availability();
    assert.deepEqual(noLfs, {
      ok: false,
      reason:
        'cannot read o/r with git: git-lfs is not installed, and the screenshots are Git LFS objects',
    });
  });

  it('resolves a ref to its commit sha with ls-remote', async () => {
    const runner = scriptedRunner(() => ok(`${SHA}\trefs/heads/main\n`));
    assert.equal(await source(runner).resolve('main'), SHA);
    assert.deepEqual(runner.calls, [
      { command: 'git', args: [...AUTH, 'ls-remote', URL, 'main', 'main^{}'], options: QUIET },
    ]);
  });

  it('takes a commit sha as it is', async () => {
    const runner = scriptedRunner(() => ok());
    assert.equal(await source(runner).resolve(SHA), SHA);
    assert.deepEqual(runner.calls, []);
  });

  it('fails on a ref git cannot list, or that the repository does not have', async () => {
    await assert.rejects(
      source(scriptedRunner(() => failed('fatal: repository not found'))).resolve('nope'),
      (error: unknown) =>
        isSource(error) && (error as Error).message.includes('fatal: repository not found'),
    );
    await assert.rejects(
      source(scriptedRunner(() => ok(''))).resolve('nope'),
      (error: unknown) =>
        isSource(error) && (error as Error).message === 'o/r has no branch or tag "nope"',
    );
  });

  it('clones the commit, pulls the LFS shots, reads the stories and deletes the clone', async () => {
    const fs = memoryFileSystem();
    const git = fixtureGit(fs, await fixtureFiles());
    const sha = 'c'.repeat(40);
    const snapshot = await source(git, fs).fetch(sha);
    const checkout = '/tmp/story-contract-1/checkout';
    assert.deepEqual(
      git.calls.map((call) => call.args),
      [
        [...AUTH, ...NO_SMUDGE, ...CLONE, '--revision', sha, URL, checkout],
        [...AUTH, '-C', checkout, 'lfs', 'pull'],
      ],
    );
    assert.equal(snapshot.repo, 'o/r');
    assert.equal(snapshot.browseUrl, `https://github.com/o/r/blob/${sha}/docs/user_stories`);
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
      runner: fixtureGit(fs, await fixtureFiles()),
    }).fetch('c'.repeat(40));
    assert.ok(!snapshot.areas.some((area) => area.name === 'send.md'));
  });

  it('deletes the clone when the clone, the LFS pull or a read fails', async () => {
    const fs = memoryFileSystem();
    await assert.rejects(
      source(
        scriptedRunner(() => failed('fatal: no such commit')),
        fs,
      ).fetch('d'.repeat(40)),
      isSource,
    );
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-1']);

    const lfs = memoryFileSystem();
    await assert.rejects(
      source(
        scriptedRunner(({ args }) => (args.includes('lfs') ? failed('batch failed') : ok())),
        lfs,
      ).fetch('d'.repeat(40)),
      (error: unknown) => isSource(error) && (error as Error).message.includes('lfs pull failed'),
    );
    assert.deepEqual(lfs.removedTempDirs, ['/tmp/story-contract-1']);

    const vanishing = memoryFileSystem();
    const runner = scriptedRunner(({ args }) => {
      vanishing.files.set(`${args.at(-1)}/docs/user_stories/glossary.md`, toBytes('x'));
      return ok();
    });
    const reading = { ...vanishing, read: async () => null };
    await assert.rejects(
      source(runner, reading).fetch('d'.repeat(40)),
      (error: unknown) => isSource(error) && (error as Error).message.includes('vanished'),
    );
  });
});
