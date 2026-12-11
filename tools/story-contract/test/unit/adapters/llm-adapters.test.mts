import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ApiClient,
  anthropicApiProposer,
  anthropicSdkClient,
} from '../../../src/adapters/anthropic-api-proposer.mts';
import { cliLlmProposer, usageOf } from '../../../src/adapters/cli-llm-proposer.mts';
import { CLI_PROVIDERS, type CliCall } from '../../../src/adapters/cli-llm-providers.mts';
import { parseDiagnostics, tscTypeChecker } from '../../../src/adapters/tsc-type-checker.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { DEFAULT_PROVIDER_ORDER } from '../../../src/domain/llm.mts';
import type { RunOptions } from '../../../src/ports/process-runner.mts';
import { type Call, failed, memoryFileSystem, ok, scriptedRunner } from '../../support/fakes.mts';
import { request } from '../../support/llm.mts';

const spec = (name: string) => {
  const found = CLI_PROVIDERS.find((item) => item.name === name);
  if (found === undefined) throw new Error(name);
  return found;
};

const llmError = (message: RegExp) => (error: unknown) =>
  error instanceof StoryContractError && error.code === 'llm' && message.test(error.message);

const IMAGE = { path: '/u/shots/a-1.webp', mediaType: 'image/webp' };
const PROPOSAL = { steps: [], overrides: [] };

/** A CLI that answers its probe and its prompt from a script, and records each call. */
const cli = (name: string, reply: (call: Call) => ReturnType<typeof ok>) => {
  const fs = memoryFileSystem({ '/u/shots/a-1.webp': 'img', '/home/.grok/auth.json': '{}' });
  const runner = scriptedRunner(reply);
  return { fs, runner, proposer: cliLlmProposer(spec(name), { runner, fs, home: '/home' }) };
};

const reason = async (name: string, reply: (call: Call) => ReturnType<typeof ok>) =>
  cli(name, reply).proposer.available();

describe('subscription CLI proposers', () => {
  it('has one row per CLI, in the default order', () => {
    assert.deepEqual(
      CLI_PROVIDERS.map((item) => item.name),
      [...DEFAULT_PROVIDER_ORDER],
    );
  });

  it('runs Claude Code headless with no tools but Read, in a temp directory, and reads its structured output', async () => {
    const { fs, runner, proposer } = cli('claude', ({ args }) =>
      ok(
        args.includes('auth')
          ? '{"loggedIn": true}'
          : JSON.stringify({
              structured_output: PROPOSAL,
              usage: { input_tokens: 5, cache_read_input_tokens: 2, output_tokens: 3 },
            }),
      ),
    );
    assert.equal(proposer.images, true);
    assert.deepEqual(await proposer.available(), { ok: true });
    const answer = await proposer.propose(request({ images: [IMAGE] }));
    assert.deepEqual(answer, {
      output: PROPOSAL,
      usage: { inputTokens: 5, cacheWriteTokens: 0, cacheReadTokens: 2, outputTokens: 3 },
      model: 'claude-opus-5-5',
    });
    const call = runner.calls[1] as Call;
    const options = call.options as RunOptions;
    assert.deepEqual(options.env, { ANTHROPIC_API_KEY: '' });
    assert.match(options.cwd as string, /^\/tmp\/story-contract-llm-/);
    assert.match(
      options.input as string,
      /^context\n\nprompt\n\nRead these screenshot files first: \/tmp\/story-contract-llm-\d+\/shots\/a-1\.webp\.$/,
    );
    const tools = call.args.indexOf('--tools');
    assert.deepEqual(call.args.slice(tools, tools + 4), [
      '--tools',
      'Read',
      '--allowedTools',
      'Read',
    ]);
    assert.deepEqual(fs.removedTempDirs, [options.cwd]);
    assert.equal(await proposer.countTokens(request()), 4);
  });

  it('reads Codex from its output file, attaching screenshots with --image', async () => {
    let out = '';
    const { fs, runner, proposer } = cli('codex', ({ args }) => {
      out = args[args.indexOf('--output-last-message') + 1] ?? '';
      return ok('');
    });
    const writeAnswer = runner.run;
    runner.run = async (command, args, options) => {
      const result = await writeAnswer(command, args, options);
      if (out !== '') fs.files.set(out, new TextEncoder().encode(JSON.stringify(PROPOSAL)));
      return result;
    };
    const gone = { path: '/u/shots/gone.webp', mediaType: 'image/webp' };
    assert.deepEqual((await proposer.propose(request({ images: [IMAGE, gone] }))).output, PROPOSAL);
    const args = runner.calls[0]?.args ?? [];
    assert.deepEqual(args.slice(0, 3), ['exec', '--sandbox', 'read-only']);
    assert.ok(args.includes('--image'));
    assert.equal(runner.calls[0]?.options?.input?.includes('Read these screenshot'), false);
  });

  it('parses a text-only CLI loosely, and takes the first key that holds JSON', async () => {
    const kimi = cli('kimi', () => ok(`Sure:\n\`\`\`json\n${JSON.stringify(PROPOSAL)}\n\`\`\``));
    assert.equal(kimi.proposer.images, false);
    assert.equal(kimi.proposer.model, 'kimi default');
    assert.deepEqual((await kimi.proposer.propose(request())).output, PROPOSAL);
    assert.equal(kimi.runner.calls[0]?.options?.input, undefined);
    const grok = cli('grok', () =>
      ok(JSON.stringify({ structuredOutput: null, text: JSON.stringify(PROPOSAL) })),
    );
    assert.deepEqual((await grok.proposer.propose(request())).output, PROPOSAL);
    const list = cli('grok', () => ok('[1, 2]'));
    await assert.rejects(list.proposer.propose(request()), llmError(/no JSON object/));
    const agy = cli('agy', () =>
      ok(JSON.stringify({ status: 'SUCCESS', response: JSON.stringify(PROPOSAL) })),
    );
    assert.deepEqual((await agy.proposer.propose(request())).output, PROPOSAL);
  });

  it('fails a request on an exit code, a reported error or no JSON, naming the CLI only', async () => {
    await assert.rejects(
      cli('claude', () => failed('secret', 2)).proposer.propose(request()),
      llmError(/^claude exited with 2$/),
    );
    await assert.rejects(
      cli('agy', () => ok('{"status":"ERROR","error":"quota"}')).proposer.propose(request()),
      llmError(/agy reported an error/),
    );
    await assert.rejects(
      cli('gemini', () => ok('{"response":"no json"}')).proposer.propose(request()),
      llmError(/gemini answered with no JSON/),
    );
    await assert.rejects(
      cli('kimi', () => ok('nothing')).proposer.propose(request()),
      llmError(/kimi answered with no JSON/),
    );
    const codex = cli('codex', () => ok(''));
    await assert.rejects(
      codex.proposer.propose(request()),
      llmError(/codex answered with no JSON/),
    );
    assert.equal(codex.fs.removedTempDirs.length, 1);
  });

  it('detects a CLI by its login check or its credentials file, never prompting', async () => {
    assert.deepEqual(await reason('claude', () => failed('', 127)), {
      ok: false,
      reason: 'claude is not installed',
    });
    assert.deepEqual(await reason('claude', () => ok('{"loggedIn": false}')), {
      ok: false,
      reason: 'claude is not signed in',
    });
    assert.deepEqual(await reason('codex', () => ok('Logged in using ChatGPT')), { ok: true });
    assert.deepEqual(await reason('codex', () => ok('Logged in using an API key')), {
      ok: false,
      reason: 'codex is not signed in',
    });
    assert.deepEqual(await reason('grok', () => ok('1.0')), { ok: true });
    assert.deepEqual(await reason('gemini', () => ok('1.0')), {
      ok: false,
      reason: 'gemini is not signed in',
    });
    assert.deepEqual(await reason('gemini', () => failed('', 127)), {
      ok: false,
      reason: 'gemini is not installed',
    });
  });

  it('builds each CLI its read-only arguments', () => {
    const call: CliCall = {
      cwd: '/t',
      prompt: 'P',
      promptFile: '/t/prompt.md',
      schema: '{}',
      schemaFile: '/t/schema.json',
      outputFile: '/t/answer.json',
      images: [],
    };
    const argsOf = (name: string) => spec(name).args(call);
    assert.ok(argsOf('claude').join(' ').includes('--tools  --no-session-persistence'));
    assert.ok(argsOf('agy').includes('-p=P') && argsOf('agy').includes('plan'));
    assert.deepEqual(argsOf('gemini').slice(2, 4), ['--approval-mode', 'plan']);
    assert.deepEqual(argsOf('kimi'), ['--prompt', 'P\n\nAnswer with the JSON object only.']);
    assert.ok(argsOf('grok').includes('/t/prompt.md') && argsOf('grok').includes('plan'));
  });

  it('reads usage where a CLI reports it', () => {
    assert.equal(usageOf({}), null);
    assert.equal(usageOf('x'), null);
    assert.deepEqual(usageOf({ usage: { cache_read_tokens: 1 } }), {
      inputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 1,
      outputTokens: 0,
    });
  });
});

const message = (overrides: Record<string, unknown> = {}) => ({
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(PROPOSAL) }],
  usage: {
    input_tokens: 10,
    cache_creation_input_tokens: 4,
    cache_read_input_tokens: null,
    output_tokens: 2,
  },
  ...overrides,
});
const api = (reply: Record<string, unknown>, hasKey = true) => {
  const params: unknown[] = [];
  const client = {
    beta: {
      messages: {
        countTokens: async (value: unknown) => {
          params.push(value);
          return { input_tokens: 42 };
        },
        stream: (value: unknown) => {
          params.push(value);
          return { finalMessage: async () => reply };
        },
      },
    },
  } as unknown as ApiClient;
  const fs = memoryFileSystem({ '/u/shots/a-1.webp': 'img' });
  return { params, proposer: anthropicApiProposer({ fs, hasKey, client: async () => client }) };
};

describe('Anthropic API proposer', () => {
  it('streams Opus 5.5 with the context cached, the schema enforced and refusals routed to the fallback', async () => {
    const { params, proposer } = api(message());
    assert.equal(proposer.billing, 'pay-per-token');
    assert.deepEqual(await proposer.available(), { ok: true });
    assert.deepEqual(await api(message(), false).proposer.available(), {
      ok: false,
      reason: 'ANTHROPIC_API_KEY is not set',
    });
    assert.equal(await proposer.countTokens(request()), 42);
    const answer = await proposer.propose(request({ images: [IMAGE] }));
    assert.deepEqual(answer, {
      output: PROPOSAL,
      usage: { inputTokens: 10, cacheWriteTokens: 4, cacheReadTokens: 0, outputTokens: 2 },
      model: 'claude-opus-5-5',
    });
    const sent = params[1] as Record<string, unknown>;
    assert.equal(sent.model, 'claude-opus-5-5');
    assert.equal(sent.fallbacks, 'default');
    assert.deepEqual(sent.betas, ['server-side-fallback-2026-07-01']);
    assert.deepEqual((sent.system as { cache_control: unknown }[])[0]?.cache_control, {
      type: 'ephemeral',
    });
    assert.deepEqual((sent.output_config as { effort: string }).effort, 'high');
    const [image] =
      (sent.messages as { content: { source?: { data: string } }[] }[])[0]?.content ?? [];
    assert.equal(image?.source?.data, Buffer.from('img').toString('base64'));
  });

  it('sends an image it cannot read as empty, and counts no cache write it is not told of', async () => {
    const { proposer, params } = api(
      message({
        usage: {
          input_tokens: 1,
          cache_creation_input_tokens: null,
          cache_read_input_tokens: 3,
          output_tokens: 1,
        },
      }),
    );
    const gone = { path: '/u/shots/gone.webp', mediaType: 'image/webp' };
    const answer = await proposer.propose(request({ images: [gone] }));
    assert.equal(answer.usage?.cacheWriteTokens, 0);
    assert.equal(answer.usage?.cacheReadTokens, 3);
    const [image] =
      (
        (params[0] as Record<string, unknown>).messages as {
          content: { source?: { data: string } }[];
        }[]
      )[0]?.content ?? [];
    assert.equal(image?.source?.data, '');
  });

  it('fails on a refusal, a cut-off answer or one that is not JSON', async () => {
    await assert.rejects(
      api(message({ stop_reason: 'refusal' })).proposer.propose(request()),
      llmError(/declined/),
    );
    await assert.rejects(
      api(message({ stop_reason: 'max_tokens' })).proposer.propose(request()),
      llmError(/max_tokens/),
    );
    await assert.rejects(
      api(message({ content: [{ type: 'text', text: 'no' }] })).proposer.propose(request()),
      llmError(/not JSON/),
    );
  });

  it('makes the SDK client on demand', async () => {
    const before = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
    try {
      const client = await anthropicSdkClient();
      assert.equal(typeof client.beta.messages.stream, 'function');
    } finally {
      if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = before;
    }
  });
});

describe('tsc type checker', () => {
  it('runs tsc on the files from their own directory, and reads its diagnostics', async () => {
    const fs = memoryFileSystem();
    const runner = scriptedRunner(() =>
      failed("a.mts(3,5): error TS2304: Cannot find name 'x'.\nother noise", 2),
    );
    const checker = tscTypeChecker({ runner, fs, tsc: '/lib/tsc', typeRoots: '/lib/@types' });
    assert.deepEqual(await checker.check(['/s/proposed/a.mts']), [
      { file: '/s/proposed/a.mts', line: 3, message: "TS2304: Cannot find name 'x'." },
    ]);
    const [call] = runner.calls;
    assert.equal(call?.options?.cwd, '/s/proposed');
    assert.equal(call?.command, '/lib/tsc');
    assert.equal(fs.removedTempDirs.length, 1);
    assert.deepEqual(parseDiagnostics('../b.mts(1,1): error TS1: x', '/s/p'), [
      { file: '/s/b.mts', line: 1, message: 'TS1: x' },
    ]);
  });

  it('runs from its scratch directory when given no file', async () => {
    const runner = scriptedRunner(() => ok(''));
    await tscTypeChecker({ runner, fs: memoryFileSystem(), tsc: 't', typeRoots: 'r' }).check([]);
    assert.equal(runner.calls[0]?.options?.cwd, '/tmp');
  });
});
