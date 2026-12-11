import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIXTURE_STORIES, fixtureFiles } from '../support/fakes.mts';

/** The real CLI, run as a process over the fixture stories, with a fake git on the PATH. */

const MAIN = fileURLToPath(new URL('../../src/cli/main.mts', import.meta.url));
const FAKE_GIT = fileURLToPath(new URL('./fake-git/', import.meta.url));
const CONFIG = fileURLToPath(new URL('./story-contract.config.mts', import.meta.url));
const SHA = 'e'.repeat(40);

describe('story-contract import and verify, end to end', () => {
  let root = '';
  let stories = '';
  let out = '';
  let config = '';

  const run = (argv: readonly string[], extraEnv: Record<string, string> = {}) => {
    const env = {
      ...process.env,
      PATH: `${FAKE_GIT}${path.delimiter}${process.env.PATH}`,
      FAKE_GIT_STORIES: stories,
      FAKE_GIT_SHA: SHA,
      ...extraEnv,
    };
    const result = spawnSync(process.execPath, [MAIN, ...argv], {
      env,
      encoding: 'utf8',
    });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  const cli = (args: readonly string[], extraEnv: Record<string, string> = {}) =>
    run(['import', '--config', config, ...args], extraEnv);

  const tree = async () =>
    new Map((await fixtureFiles(out)).map((file) => [file.name, file.bytes]));

  before(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'story-contract-e2e-'));
    stories = path.join(root, 'stories');
    out = path.join(root, 'user-stories');
    config = path.join(out, 'story-contract.config.mts');
    await cp(FIXTURE_STORIES, stories, { recursive: true });
    await cp(CONFIG, config);
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('imports the stories', async () => {
    const result = cli([]);
    assert.equal(result.code, 0, result.stderr);
    assert.match(
      result.stdout,
      new RegExp(
        `imported example/stories@${SHA} \\(main\\): 28 stories, 32 scenarios \\(4 stories with more than one\\), 13 areas`,
      ),
    );
    const files = await tree();
    assert.equal([...files.keys()].filter((file) => file.endsWith('.feature')).length, 28);
    assert.ok(files.has('index.json') && files.has('source.json') && files.has('glossary.md'));
    assert.ok(files.has('upstream/no_shots.json') && files.has('upstream/decisions.json'));
    assert.ok([...files.keys()].some((file) => file.startsWith('shots/')));
    assert.ok(files.has('story-contract.config.mts'));
  });

  it('writes a byte-identical tree on a re-run', async () => {
    const first = await tree();
    const result = cli([]);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /0 files written, 0 removed/);
    assert.deepEqual(await tree(), first);
  });

  it('passes --check', () => {
    const result = cli(['--check']);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /^up to date with example\/stories@/);
  });

  it('verifies the imported tree offline, then fails it once a file is edited', async () => {
    const offline = { FAKE_GIT_OFFLINE: '1' };
    const ok = run(['verify', '--config', config], offline);
    assert.equal(ok.code, 0, ok.stderr);
    assert.match(ok.stdout, /is consistent: 28 stories, 32 scenarios, \d+ files/);
    const feature = path.join(out, 'send', (await readdir(path.join(out, 'send')))[0] ?? '');
    const text = await readFile(feature, 'utf8');
    await writeFile(feature, text.replace('Scenario:', 'Scenario: Edited by hand,'));
    const broken = run(['verify', '--config', config], offline);
    assert.equal(broken.code, 1);
    assert.match(
      broken.stderr,
      /is not consistent with its index\.json:\n {2}send\/send-\d+\.feature: scenarios differ from index\.json/,
    );
    await writeFile(feature, text);
  });

  it('fails --check once the source changes, and writes nothing', async () => {
    const untouched = await tree();
    const send = path.join(stories, 'send.md');
    await writeFile(
      send,
      (await readFile(send, 'utf8')).replace('Scenario:', 'Scenario: Changed upstream,'),
    );
    const result = cli(['--check']);
    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /^error: .* does not match example\/stories@e+:\n {2}differs or missing: send\/send-\d+\.feature/,
    );
    assert.deepEqual(await tree(), untouched);
  });

  it('fails on a duplicate id', async () => {
    const card = path.join(stories, 'card.md');
    const text = await readFile(card, 'utf8');
    const first = text.slice(
      text.indexOf('## card-'),
      text.indexOf('```\n', text.indexOf('```gherkin')) + 4,
    );
    await writeFile(card, `${text}\n${first}`);
    const result = cli([]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /error: card-\d+ appears twice: card\.md:\d+ and card\.md:\d+/);
  });

  it('skips with a warning when git cannot reach the source and --skip-unavailable is set', () => {
    const result = cli(['--check', '--skip-unavailable'], { FAKE_GIT_OFFLINE: '1' });
    assert.equal(result.code, 0);
    assert.equal(
      result.stderr,
      "warning: import skipped: cannot read example/stories with git: fatal: could not read Username for 'https://github.com' (fake git)\n",
    );
  });

  it('fails without --skip-unavailable when git cannot reach the source', () => {
    const result = cli(['--ref', 'main'], { FAKE_GIT_OFFLINE: '1' });
    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /^error: git ls-remote https:\/\/github\.com\/example\/stories\.git main main\^\{\} failed: fatal: could not read Username/,
    );
  });
});
