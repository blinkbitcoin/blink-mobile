import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCliArgs } from '../../../src/cli/args.mts';
import { LIBRARY_ROOT, providers } from '../../../src/cli/llm.mts';
import { runCli } from '../../../src/cli/run.mts';
import { toText } from '../../../src/domain/text.mts';
import * as dsl from '../../../src/dsl/index.mts';
import { step } from '../../../src/dsl/index.mts';
import appMap from '../../fixtures/contract/app-map.mts';
import assertions from '../../fixtures/contract/steps/assertions.mts';
import navigation from '../../fixtures/contract/steps/navigation.mts';
import strings from '../../fixtures/contract/strings.mts';
import { writeImportedStories } from '../../support/contract.mts';
import { type Call, failed, memoryFileSystem, ok, scriptedRunner } from '../../support/fakes.mts';
import { type FakeRuntime, fakeRuntime } from '../../support/runtime.mts';

const DIR = '/repo/user-stories';
const CONFIG = `${DIR}/c.mts`;
const STEPS = `${DIR}/adapter/steps`;
const DSL = fileURLToPath(new URL('../../../src/dsl/index.mts', import.meta.url));

/** The first pending line a batch prompt lists, as a fake Claude Code would read it. */
const firstLine = (prompt: string): string =>
  /- line: `(?:Given|When|Then) ([^`]+)`/.exec(prompt)?.[1] ?? '';

/** Claude Code, signed in, proposing a do-nothing step for the first pending line it is sent. */
/** Other programs: the formatter fails, tsc finds nothing. */
const OTHERS: Readonly<Record<string, ReturnType<typeof ok>>> = { pnpm: failed('', 1) };

const claude = (proposed: string[], signedIn = true) =>
  scriptedRunner(({ command, args, options }: Call) => {
    if (command !== 'claude') return OTHERS[command] ?? ok('');
    if (args.includes('auth')) return ok(`{"loggedIn": ${signedIn}}`);
    const line = firstLine(options?.input ?? '');
    proposed.push(line);
    const definition = `step(${JSON.stringify(line)}, () => [])`;
    const output = {
      steps: [{ pattern: line, definition, examples: [{ line: `When ${line}`, actions: '[]' }] }],
      overrides: [],
    };
    return ok(
      JSON.stringify({ structured_output: output, usage: { input_tokens: 10, output_tokens: 5 } }),
    );
  });

const llmRuntime = async (
  options: { env?: Record<string, string>; signedIn?: boolean; format?: string[] } = {},
) => {
  const fs = memoryFileSystem({ [`${STEPS}/navigation.mts`]: '', [`${STEPS}/assertions.mts`]: '' });
  const entries = await writeImportedStories(fs, DIR);
  const proposed: string[] = [];
  const base = fakeRuntime({
    fs,
    env: options.env ?? {},
    runner: claude(proposed, options.signedIn),
    modules: {
      [CONFIG]: {
        source: { repo: 'o/r', path: 'docs' },
        contract: {
          flows: '../flows',
          strings: 'strings.mts',
          appMap: 'app-map.mts',
          llmProviders: ['claude'],
          ...(options.format === undefined ? {} : { format: options.format }),
        },
      },
      [`${STEPS}/navigation.mts`]: navigation,
      [`${STEPS}/assertions.mts`]: assertions,
      [`${DIR}/strings.mts`]: strings,
      [`${DIR}/app-map.mts`]: appMap,
    },
  });
  /** A proposed or accepted module loads as the step the fake proposed. */
  const generated = async (file: string) => {
    if (file === DSL) return dsl;
    return file.includes('llm-')
      ? { default: [step(proposed.at(-1) ?? '', () => [])] }
      : base.loadModule(file);
  };
  const runtime: FakeRuntime = { ...base, loadFresh: generated, loadModule: generated };
  return { runtime, proposed, entries };
};

const cli = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli([...argv, '--config', 'user-stories/c.mts'], runtime);

const lines = (runtime: FakeRuntime) =>
  runtime.logger.lines.map(([level, message]) => `${level}: ${message}`);

describe('LLM commands', () => {
  it('stays off without --llm or STORY_CONTRACT_LLM=1, and never in compile', async () => {
    const { runtime } = await llmRuntime();
    assert.equal(await cli(runtime, 'propose'), 2);
    assert.match(lines(runtime).at(-1) ?? '', /propose asks an LLM, which is off by default/);
    assert.equal(await cli(runtime, 'compile', '--llm'), 2);
    assert.match(lines(runtime).at(-1) ?? '', /compile never asks the LLM/);
  });

  it('dry-runs the batch plan through the detected subscription CLI, sending nothing', async () => {
    const { runtime, proposed } = await llmRuntime({ env: { STORY_CONTRACT_LLM: '1' } });
    assert.equal(await cli(runtime, 'propose', '--dry-run', '--top', '3'), 0);
    const log = lines(runtime);
    assert.ok(
      log.includes(
        'info: LLM providers detected:\n  claude (subscription): available\n  anthropic-api (pay-per-token): ANTHROPIC_API_KEY is not set',
      ),
    );
    assert.ok(log.includes('info: using claude (subscription, model claude-opus-5-5)'));
    assert.ok(log.includes('info: dry run: 1 batches, nothing sent'));
    assert.match(
      log.at(-2) ?? '',
      /^info: 1 requests \(0 cached\), ~[\d,]+ input and ~4,500 output tokens/,
    );
    assert.equal(
      log.at(-1),
      'info: claude is a subscription: no per-token cost; --max-requests is 10',
    );
    assert.deepEqual(proposed, []);
  });

  it('proposes, writes for review, and accept moves the proposal in and compiles', async () => {
    const { runtime, proposed, entries } = await llmRuntime({ format: ['pnpm', 'biome'] });
    const hash = entries.find((entry) => entry.id === 'settings-044')?.scenarios[0]?.hash;
    runtime.fs.files.set(
      `${DIR}/overrides/settings-044--a-trial-account-has-no-login-methods-group.yaml`,
      new TextEncoder().encode(`hash: ${hash}\nactions:\n  - { kind: back }\n`),
    );
    assert.equal(await cli(runtime, 'propose', '--llm', '--top', '1'), 0);
    assert.equal(proposed.length, 1);
    const module =
      [...runtime.fs.files.keys()].find((file) => /\/proposed\/llm-[0-9a-f]+\.mts$/.test(file)) ??
      '';
    assert.match(lines(runtime).join('\n'), /: 1 steps and 0 overrides valid, 0 rejected/);
    assert.match(
      lines(runtime).at(-1) ?? '',
      /^info: claude: 1 requests, 10 input and 5 output tokens$/,
    );
    assert.equal(await cli(runtime, 'propose', '--llm', '--top', '1'), 0);
    assert.equal(proposed.length, 1, 'the second run is answered from the cache');
    (runtime as { env: unknown }).env = { INIT_CWD: STEPS };
    assert.equal(await cli(runtime, 'accept', `proposed/${module.split('/').at(-1)}`), 0);
    const accepted = module.replace('/proposed/', '/');
    assert.ok(runtime.fs.files.has(accepted) && !runtime.fs.files.has(module));
    assert.match(
      toText(runtime.fs.files.get(accepted) ?? new Uint8Array()),
      /from '\.\.\/\.\.\/\.\.\/.*\/src\/dsl\/index\.mts'/,
    );
    assert.ok(lines(runtime).includes(`info: accepted: ${accepted}`));
    assert.ok(
      lines(runtime).some((line) =>
        /^warn: pnpm exited with 1: format .*llm-.*\.mts yourself$/.test(line),
      ),
    );
    assert.match(lines(runtime).at(-2) ?? '', /^info: 32 scenarios: 1 ready/);
    assert.equal(await cli(runtime, 'accept'), 2);
  });

  it('plans pending scenarios in runtime mode with --llm, and fails when no provider is available', async () => {
    const { runtime } = await llmRuntime();
    assert.equal(
      await cli(runtime, 'run', '--runtime', '--dry-run', '--llm', '--id', 'settings-044'),
      0,
    );
    assert.match(lines(runtime).at(-2) ?? '', /^info: 1 scenarios: 1 ready/);
    const off = await llmRuntime({ signedIn: false });
    assert.equal(await cli(off.runtime, 'propose', '--llm'), 1);
    assert.match(lines(off.runtime).at(-1) ?? '', /no LLM provider is available for "auto"/);
  });

  it('says so when nothing is pending, warns loudly about the API, and rejects a config with an unknown provider', async () => {
    const { runtime } = await llmRuntime({ env: { ANTHROPIC_API_KEY: 'k' } });
    assert.equal(await cli(runtime, 'propose', '--llm', '--id', 'settings-044'), 0);
    assert.equal(lines(runtime).at(-1), 'info: nothing pending to propose for');
    assert.equal(await cli(runtime, 'propose', '--llm', '--dry-run', '--provider', 'nope'), 2);
    const all = providers(runtime, ['claude', 'codex']);
    assert.deepEqual(
      all.map((item) => item.name),
      ['claude', 'codex', 'anthropic-api'],
    );
    assert.throws(() => providers(runtime, ['gpt']), /contract\.llmProviders: no provider "gpt"/);
    assert.ok(LIBRARY_ROOT.endsWith('story-contract'));
  });

  it('accepts an override with no formatter, from the working directory, and needs a contract', async () => {
    const { runtime } = await llmRuntime();
    const override = `${DIR}/overrides/proposed/settings-044--x.yaml`;
    runtime.fs.files.set(
      override,
      new TextEncoder().encode('hash: sha256:x\nactions:\n  - { kind: back }\n'),
    );
    const bare = { ...runtime, cwd: `${DIR}/overrides` };
    assert.equal(
      await runCli(['accept', 'proposed/settings-044--x.yaml', '--config', CONFIG], bare),
      0,
    );
    assert.ok(runtime.fs.files.has(`${DIR}/overrides/settings-044--x.yaml`));
    assert.ok(
      lines(runtime).includes(
        'warn: override settings-044--x.yaml is for no scenario (renamed or removed upstream?): review it, then move or delete it',
      ),
    );
    const none = fakeRuntime({ modules: { [CONFIG]: { source: { repo: 'o/r', path: 'docs' } } } });
    assert.equal(await cli(none, 'accept', 'x.mts'), 1);
    assert.match(lines(none).at(-1) ?? '', /has no contract section, which accept needs/);
  });

  it('sends the helper modules the library imports, and warns loudly when the API pays', async () => {
    const { runtime } = await llmRuntime({ env: { ANTHROPIC_API_KEY: 'k' } });
    runtime.fs.files.set(
      `${STEPS}/navigation.mts`,
      new TextEncoder().encode("import { go } from '../routes.mts';\n"),
    );
    runtime.fs.files.set(
      `${DIR}/adapter/routes.mts`,
      new TextEncoder().encode('export const go = 1;\n'),
    );
    const loadModule = runtime.loadModule;
    const withRoutes = {
      ...runtime,
      loadModule: async (file: string) =>
        file.endsWith('routes.mts') ? { go: 1 } : loadModule(file),
    };
    assert.equal(await cli(withRoutes, 'propose', '--llm', '--dry-run', '--top', '1'), 0);
    assert.equal(
      await cli(
        withRoutes,
        'run',
        '--runtime',
        '--dry-run',
        '--llm',
        '--provider',
        'anthropic-api',
        '--id',
        'settings-044',
      ),
      0,
    );
    assert.ok(
      lines(runtime).some((line) => line.startsWith('warn: anthropic-api bills every token')),
    );
  });

  it('takes accept with one operand only, and the numbers it is given', () => {
    assert.equal(parseCliArgs(['accept', 'x.mts']).target, 'x.mts');
    assert.throws(() => parseCliArgs(['compile', 'x']), /one command at a time/);
    assert.throws(() => parseCliArgs(['accept', 'x', 'y']), /one command at a time/);
    assert.deepEqual(
      [parseCliArgs(['propose', '--top', '5', '--max-cost', '1.5', '--max-requests', '2'])].map(
        (a) => [a.top, a.maxCost, a.maxRequests],
      ),
      [[5, 1.5, 2]],
    );
    assert.throws(
      () => parseCliArgs(['propose', '--top', 'many']),
      /--top takes a positive number/,
    );
  });
});
