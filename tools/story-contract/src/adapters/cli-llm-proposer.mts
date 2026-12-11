import { fail } from '../domain/errors.mts';
import {
  estimateTokens,
  type LlmAnswer,
  type LlmRequest,
  type LlmUsage,
  parseJsonLoosely,
} from '../domain/llm.mts';
import { baseName } from '../domain/paths.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';
import type { Availability } from '../ports/story-source.mts';
import type { CliCall, CliProviderSpec } from './cli-llm-providers.mts';

/*
 * One subscription CLI as an LlmProposer, driven by its row in CLI_PROVIDERS: each request
 * runs it once, headless, in a new empty temp directory (the prompt, the schema and the
 * screenshots copied in), and reads its JSON answer, loosely when the CLI cannot be held to
 * a schema. Output is never echoed: a failure names the CLI and its exit code alone.
 */

export type CliProposerOptions = {
  readonly runner: ProcessRunner;
  readonly fs: FileSystem;
  /** The user's home directory, for credential-file probes. */
  readonly home: string;
};

type Fields = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const NOT_INSTALLED = 127;

const probe = async (spec: CliProviderSpec, options: CliProposerOptions): Promise<Availability> => {
  const { runner, fs, home } = options;
  if (spec.probe.kind === 'file') {
    const version = await runner.run(spec.command, ['--version'], { env: spec.env });
    if (version.code === NOT_INSTALLED)
      return { ok: false, reason: `${spec.command} is not installed` };
    const signedIn = (await fs.read(`${home}/${spec.probe.path}`)) !== null;
    return signedIn ? { ok: true } : { ok: false, reason: `${spec.command} is not signed in` };
  }
  const result = await runner.run(spec.command, spec.probe.args, { env: spec.env });
  if (result.code === NOT_INSTALLED)
    return { ok: false, reason: `${spec.command} is not installed` };
  const signedIn =
    result.code === 0 && spec.probe.signedIn.test(`${result.stdout}\n${result.stderr}`);
  return signedIn ? { ok: true } : { ok: false, reason: `${spec.command} is not signed in` };
};

const answerIn = (document: unknown, keys: readonly string[]): unknown => {
  if (keys.length === 0) return document;
  for (const key of keys) {
    const value = isRecord(document) ? document[key] : undefined;
    const parsed = typeof value === 'string' ? parseJsonLoosely(value) : value;
    if (isRecord(parsed)) return parsed;
  }
  return undefined;
};

const count = (fields: Fields, keys: readonly string[]): number =>
  keys.map((key) => fields[key]).find((value): value is number => typeof value === 'number') ?? 0;

/** Usage as Claude Code, Grok and Antigravity report it, or null when there is none. */
export const usageOf = (document: unknown): LlmUsage | null => {
  const usage = isRecord(document) ? document.usage : undefined;
  if (!isRecord(usage)) return null;
  return {
    inputTokens: count(usage, ['input_tokens']),
    cacheWriteTokens: count(usage, ['cache_creation_input_tokens']),
    cacheReadTokens: count(usage, ['cache_read_input_tokens', 'cache_read_tokens']),
    outputTokens: count(usage, ['output_tokens']),
  };
};

/** The CLI's own report of a failed turn (Claude Code's is_error, Antigravity's status). */
const reportedError = (document: unknown): boolean =>
  isRecord(document) && (document.is_error === true || document.status === 'ERROR');

const setUp = async (
  spec: CliProviderSpec,
  options: CliProposerOptions,
  request: LlmRequest,
): Promise<CliCall> => {
  const cwd = await options.fs.makeTempDir('story-contract-llm-');
  const images = await Promise.all(
    request.images.map(async (image) => {
      const target = `${cwd}/shots/${baseName(image.path)}`;
      await options.fs.write(target, (await options.fs.read(image.path)) ?? new Uint8Array());
      return target;
    }),
  );
  const reading =
    spec.images !== 'read-tool' || images.length === 0
      ? ''
      : `\n\nRead these screenshot files first: ${images.join(', ')}.`;
  const prompt = `${request.context}\n\n${request.prompt}${reading}`;
  const schema = JSON.stringify(request.schema);
  const call = {
    cwd,
    prompt,
    promptFile: `${cwd}/prompt.md`,
    schema,
    schemaFile: `${cwd}/schema.json`,
    outputFile: `${cwd}/answer.json`,
    images,
  };
  await options.fs.write(call.promptFile, toBytes(prompt));
  await options.fs.write(call.schemaFile, toBytes(schema));
  return call;
};

const read = async (spec: CliProviderSpec, options: CliProposerOptions, call: CliCall) => {
  const result = await options.runner.run(spec.command, spec.args(call), {
    cwd: call.cwd,
    env: spec.env,
    ...(spec.stdin ? { input: call.prompt } : {}),
  });
  if (result.code !== 0) fail('llm', `${spec.command} exited with ${result.code}`);
  if (spec.output.from === 'stdout') return result.stdout;
  const bytes = await options.fs.read(call.outputFile);
  return bytes === null ? '' : toText(bytes);
};

const ask = async (
  spec: CliProviderSpec,
  options: CliProposerOptions,
  request: LlmRequest,
): Promise<LlmAnswer> => {
  const call = await setUp(spec, options, request);
  try {
    const document = parseJsonLoosely(await read(spec, options, call));
    if (reportedError(document)) fail('llm', `${spec.command} reported an error for the request`);
    const output = answerIn(document, spec.output.keys);
    if (!isRecord(output)) fail('llm', `${spec.command} answered with no JSON object`);
    return { output, usage: usageOf(document), model: spec.model ?? `${spec.name} default` };
  } finally {
    await options.fs.removeTempDir(call.cwd);
  }
};

export const cliLlmProposer = (
  spec: CliProviderSpec,
  options: CliProposerOptions,
): LlmProposer => ({
  name: spec.name,
  billing: 'subscription',
  images: spec.images !== 'none',
  model: spec.model ?? `${spec.name} default`,
  available: () => probe(spec, options),
  countTokens: async (request) => estimateTokens(request),
  propose: (request) => ask(spec, options, request),
});
