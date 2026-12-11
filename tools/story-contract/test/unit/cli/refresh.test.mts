import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runCli } from '../../../src/cli/run.mts';
import { toBytes } from '../../../src/domain/text.mts';
import * as dsl from '../../../src/dsl/index.mts';
import appMap from '../../fixtures/contract/app-map.mts';
import assertions from '../../fixtures/contract/steps/assertions.mts';
import navigation from '../../fixtures/contract/steps/navigation.mts';
import strings from '../../fixtures/contract/strings.mts';
import {
  type Call,
  FIXTURE_PATH,
  failed,
  fixtureFiles,
  fixtureGit,
  memoryFileSystem,
  ok,
  scriptedRunner,
} from '../../support/fakes.mts';
import { type FakeRuntime, fakeRuntime } from '../../support/runtime.mts';

const DIR = '/repo/user-stories';
const STEPS = `${DIR}/adapter/steps`;
const CONFIG = 'user-stories/c.mts';
const DSL = fileURLToPath(new URL('../../../src/dsl/index.mts', import.meta.url));

const NAMESPACES = {
  tag: 'account',
  values: { custodial: 'A hosted account.', 'non-custodial': 'A self-hosted wallet.' },
  overrides: 'adapter/namespaces.json',
  rules: [{ namespaces: 'custodial', given: /custodial account/i }],
};

/** git serves the fixture stories (or cannot be reached); Claude Code is signed in. */
const runtimeWith = async ({
  namespaces,
  offline = false,
}: {
  readonly namespaces?: unknown;
  readonly offline?: boolean;
} = {}): Promise<FakeRuntime> => {
  const fs = memoryFileSystem({ [`${STEPS}/navigation.mts`]: '', [`${STEPS}/assertions.mts`]: '' });
  const git = fixtureGit(fs, await fixtureFiles());
  const runner = scriptedRunner((call: Call) => {
    if (call.command === 'git')
      return offline
        ? failed('fatal: offline', 128)
        : git.run(call.command, call.args, call.options);
    return call.args.includes('auth') ? ok('{"loggedIn": true}') : ok('');
  });
  const base = fakeRuntime({
    fs,
    runner,
    modules: {
      [`${DIR}/c.mts`]: {
        source: { repo: 'example/stories', path: FIXTURE_PATH },
        contract: {
          flows: '../flows',
          strings: 'strings.mts',
          appMap: 'app-map.mts',
          llmProviders: ['claude'],
          ...(namespaces === undefined ? {} : { namespaces }),
        },
      },
      [`${STEPS}/navigation.mts`]: navigation,
      [`${STEPS}/assertions.mts`]: assertions,
      [`${DIR}/strings.mts`]: strings,
      [`${DIR}/app-map.mts`]: appMap,
    },
  });
  /** The proposer's workspace loads the DSL module itself. */
  const load = async (file: string) => (file === DSL ? dsl : base.loadModule(file));
  return { ...base, loadModule: load, loadFresh: load };
};

const refresh = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli(['refresh', ...argv, '--config', CONFIG], runtime);

const log = (runtime: FakeRuntime) =>
  runtime.logger.lines.map(([level, line]) => `${level}: ${line}`).join('\n');

describe('refresh', () => {
  it('with --llm, plans proposals for the new scenarios after writing refresh.md', async () => {
    const runtime = await runtimeWith({ namespaces: NAMESPACES });
    const code = await refresh(runtime, '--llm', '--dry-run');
    assert.equal(code, 0, log(runtime));
    assert.ok(runtime.fs.files.has(`${DIR}/reports/refresh.md`));
    assert.match(
      log(runtime),
      /wrote \/repo\/user-stories\/reports\/refresh\.md\n[\s\S]*: \d+ scenarios, [\s\S]*dry run: \d+ batches, nothing sent/,
    );
  });

  it('proposes only steps for a consumer without namespaces', async () => {
    const runtime = await runtimeWith();
    const code = await refresh(runtime, '--llm', '--dry-run');
    assert.equal(code, 0, log(runtime));
    assert.match(log(runtime), /dry run: \d+ batches, nothing sent/);
    assert.doesNotMatch(log(runtime), /namespaces-[0-9a-f]{8}/);
  });

  it('stops after a skipped import, writing nothing', async () => {
    const runtime = await runtimeWith({ offline: true });
    assert.equal(await refresh(runtime, '--skip-unavailable'), 0);
    assert.match(log(runtime), /^warn: import skipped: /m);
    assert.ok(!runtime.fs.files.has(`${DIR}/reports/refresh.md`));
  });

  it('fails on an index it cannot read, and on options it does not take', async () => {
    const runtime = await runtimeWith();
    runtime.fs.files.set(`${DIR}/index.json`, toBytes('{'));
    assert.equal(await refresh(runtime), 1);
    assert.equal(await refresh(runtime, '--check'), 2);
    const bare = fakeRuntime({
      modules: { [`${DIR}/c.mts`]: { source: { repo: 'o/r', path: 'd' } } },
    });
    assert.equal(await refresh(bare), 1);
    assert.match(log(bare), /has no contract section, which refresh needs/);
  });
});
