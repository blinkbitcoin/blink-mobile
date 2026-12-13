import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIXTURE_STORIES, FIXTURES } from '../support/fakes.mts';

/*
 * The real CLI, run as a process, proposing with a fake Claude Code on PATH (no network):
 * detection, a dry run, a run whose proposals are type-checked by the real tsc and run
 * through the step tester, the answer cache, the generated test, then accept and compile.
 */

const MAIN = fileURLToPath(new URL('../../src/cli/main.mts', import.meta.url));
const DSL = fileURLToPath(new URL('../../src/dsl/index.mts', import.meta.url));
const FAKE_GIT = fileURLToPath(new URL('./fake-git/', import.meta.url));
const FAKE_LLM = fileURLToPath(new URL('./fake-llm/', import.meta.url));
const CONTRACT = path.join(FIXTURES, 'contract');

const configModule = () => `export default {
  source: { repo: 'example/stories', path: 'docs/user_stories', ref: 'main' },
  outputDir: '.',
  contract: {
    strings: ${JSON.stringify(path.join(CONTRACT, 'strings.mts'))},
    appMap: ${JSON.stringify(path.join(CONTRACT, 'app-map.mts'))},
    fixtureCatalog: ${JSON.stringify(path.join(CONTRACT, 'fixture-catalog.mts'))},
    flows: '../flows',
    llmProviders: ['claude'],
  },
};
`;

describe('story-contract propose and accept, end to end', () => {
  let root = '';
  let out = '';
  let log = '';

  const cli = (...argv: string[]) => {
    const env = {
      ...process.env,
      PATH: `${FAKE_LLM}${path.delimiter}${FAKE_GIT}${path.delimiter}${process.env.PATH}`,
      FAKE_GIT_STORIES: path.join(root, 'stories'),
      FAKE_GIT_SHA: 'e'.repeat(40),
      FAKE_CLAUDE_LOG: log,
      ANTHROPIC_API_KEY: 'must-not-reach-claude',
    };
    const config = path.join(out, 'story-contract.config.mts');
    const result = spawnSync(process.execPath, [MAIN, ...argv, '--config', config], {
      env,
      encoding: 'utf8',
    });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  const calls = async () =>
    (await readFile(log, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { args: string[]; cwd: string; key: string | null })
      .filter((call) => call.args.includes('-p'));

  before(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'story-contract-e2e-')));
    out = path.join(root, 'user-stories');
    log = path.join(root, 'claude.log');
    await cp(FIXTURE_STORIES, path.join(root, 'stories'), { recursive: true });
    const steps = path.join(out, 'adapter/steps');
    await mkdir(steps, { recursive: true });
    for (const name of await readdir(path.join(CONTRACT, 'steps'))) {
      const text = await readFile(path.join(CONTRACT, 'steps', name), 'utf8');
      await writeFile(
        path.join(steps, name),
        text.replace('../../../../src/dsl/index.mts', path.relative(steps, DSL)),
      );
    }
    await writeFile(path.join(out, 'story-contract.config.mts'), configModule());
    await writeFile(log, '');
    assert.equal(cli('import').code, 0);
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('detects Claude Code and plans the batches, sending nothing', async () => {
    const result = cli('propose', '--llm', '--dry-run', '--top', '2');
    assert.equal(result.code, 0, result.stderr);
    assert.match(
      result.stdout,
      /^LLM providers detected:\n {2}claude \(subscription\): available\n {2}anthropic-api \(pay-per-token\): available\nusing claude \(subscription, model claude-opus-5-5\)\ndry run: 1 batches, nothing sent\n/,
    );
    assert.match(
      result.stdout,
      /claude is a subscription: no per-token cost; --max-requests is 10\n$/,
    );
    assert.deepEqual(await calls(), []);
  });

  it('writes what passes the type checker and the step tester, and why the rest failed', async () => {
    const result = cli('propose', '--llm', '--top', '2');
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /: 1 steps and 1 overrides valid, 1 rejected\n/);
    assert.match(result.stdout, /claude: 1 requests, 100 input and 20 output tokens\n$/);
    const [call] = await calls();
    assert.match(call?.cwd ?? '', /story-contract-llm-/);
    assert.equal(
      call?.key,
      '',
      'the API key is kept from Claude Code, so it bills the subscription',
    );
    // The screenshots are read with Claude Code's Read tool, its only tool.
    assert.deepEqual(
      call?.args.slice(call.args.indexOf('--tools'), call.args.indexOf('--tools') + 4),
      ['--tools', 'Read', '--allowedTools', 'Read'],
    );
    const proposed = path.join(out, 'adapter/steps/proposed');
    const files = await readdir(proposed);
    const module = files.find((file) => /^llm-[0-9a-f]+\.mts$/.test(file)) ?? '';
    const rejected = await readFile(
      path.join(proposed, 'rejected', module.replace('.mts', '.md')),
      'utf8',
    );
    assert.match(rejected, /type error: TS2304: Cannot find name 'nothing'/);
    const test = spawnSync(
      process.execPath,
      ['--test', path.join(proposed, module.replace('.mts', '.test.mts'))],
      { encoding: 'utf8' },
    );
    assert.equal(test.status, 0, test.stdout);
    assert.equal((await readdir(path.join(out, 'overrides/proposed'))).length, 1);

    assert.equal(cli('propose', '--llm', '--top', '2').code, 0);
    assert.equal((await calls()).length, 1, 'the second run is answered from the cache');

    const accepted = cli('accept', path.join(proposed, module));
    assert.equal(accepted.code, 0, accepted.stderr);
    assert.match(
      accepted.stdout,
      /accepted: .*\/adapter\/steps\/llm-[0-9a-f]+\.mts\naccepted: .*\.test\.mts\n32 scenarios: /,
    );
    const [override = ''] = await readdir(path.join(out, 'overrides/proposed'));
    assert.equal(cli('accept', path.join(out, 'overrides/proposed', override)).code, 0);
    const moved = spawnSync(
      process.execPath,
      ['--test', path.join(out, 'adapter/steps', module.replace('.mts', '.test.mts'))],
      { encoding: 'utf8' },
    );
    assert.equal(moved.status, 0, moved.stdout);
  });
});
