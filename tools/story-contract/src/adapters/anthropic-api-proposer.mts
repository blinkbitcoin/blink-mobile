import type {
  BetaMessage,
  BetaMessageParam,
  BetaTextBlockParam,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { fail } from '../domain/errors.mts';
import type { LlmAnswer, LlmRequest, LlmUsage } from '../domain/llm.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';

/*
 * The pay-per-token last resort: the Anthropic API through the official SDK, used only with
 * `--provider anthropic-api` or when no subscription CLI is available. Claude Opus 5.5 with
 * adaptive thinking (on by default; effort set to high, its default being medium), the shared
 * context cached (cache_control on the system block), the answer held to the schema by
 * structured outputs, a refusal routed to the server-side fallback, the request streamed so a
 * long answer never hits a timeout, and input counted with the token-counting endpoint.
 */

export const API_MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** The part of the SDK client the adapter uses, so a test can hand it a fake. */
export type ApiClient = {
  readonly beta: {
    readonly messages: {
      countTokens(params: CountParams): Promise<{ readonly input_tokens: number }>;
      stream(params: StreamParams): { finalMessage(): Promise<BetaMessage> };
    };
  };
};

type StreamParams = MessageCreateParamsNonStreaming & { readonly fallbacks?: 'default' };
type CountParams = Pick<
  MessageCreateParamsNonStreaming,
  'model' | 'system' | 'messages' | 'output_config' | 'betas'
>;

export type ApiProposerOptions = {
  readonly fs: FileSystem;
  /** Whether ANTHROPIC_API_KEY is set; the key itself never reaches this code. */
  readonly hasKey: boolean;
  /** The SDK client, made on first use. */
  readonly client: () => Promise<ApiClient>;
};

const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

const userMessage = async (fs: FileSystem, request: LlmRequest): Promise<BetaMessageParam> => {
  const images = await Promise.all(
    request.images.map(async (image) => ({
      type: 'image' as const,
      source: {
        type: 'base64' as const,
        media_type: image.mediaType as 'image/webp',
        data: toBase64((await fs.read(image.path)) ?? new Uint8Array()),
      },
    })),
  );
  return { role: 'user', content: [...images, { type: 'text', text: request.prompt }] };
};

const params = async (fs: FileSystem, request: LlmRequest): Promise<CountParams> => {
  const system: BetaTextBlockParam[] = [
    { type: 'text', text: request.context, cache_control: { type: 'ephemeral' } },
  ];
  return {
    model: API_MODEL,
    system,
    messages: [await userMessage(fs, request)],
    output_config: {
      effort: 'high',
      format: { type: 'json_schema', schema: { ...request.schema } },
    },
    betas: [FALLBACK_BETA],
  };
};

const usageOf = (message: BetaMessage): LlmUsage => ({
  inputTokens: message.usage.input_tokens,
  cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
  cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
  outputTokens: message.usage.output_tokens,
});

const answerOf = (message: BetaMessage): LlmAnswer => {
  if (message.stop_reason === 'refusal') fail('llm', 'the model declined the request');
  if (message.stop_reason === 'max_tokens') fail('llm', 'the answer ran past max_tokens');
  const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : []));
  try {
    return { output: JSON.parse(text.join('')), usage: usageOf(message), model: message.model };
  } catch {
    return fail('llm', 'the answer was not JSON');
  }
};

export const anthropicApiProposer = (options: ApiProposerOptions): LlmProposer => ({
  name: 'anthropic-api',
  billing: 'pay-per-token',
  images: true,
  model: API_MODEL,
  available: async () =>
    options.hasKey ? { ok: true } : { ok: false, reason: 'ANTHROPIC_API_KEY is not set' },
  countTokens: async (request) => {
    const client = await options.client();
    return (await client.beta.messages.countTokens(await params(options.fs, request))).input_tokens;
  },
  propose: async (request) => {
    const client = await options.client();
    const base = await params(options.fs, request);
    const stream = client.beta.messages.stream({
      ...base,
      max_tokens: request.maxOutputTokens,
      fallbacks: 'default',
    });
    return answerOf(await stream.finalMessage());
  },
});

/**
 * The SDK's client, loaded on first use so no other command pays for it. It reads
 * ANTHROPIC_API_KEY itself, and retries rate limits (429, honouring retry-after) and server
 * errors with backoff, four times.
 */
export const anthropicSdkClient = async (): Promise<ApiClient> => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({ maxRetries: 4 }) as unknown as ApiClient;
};
