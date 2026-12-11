/*
 * What the LLM-assisted proposer asks a model and gets back, whichever provider answers: a
 * subscription CLI (Claude Code, Codex, …) or the pay-per-token API. Plus the prices a
 * pay-per-token ceiling is checked against, and how a reply is read when a CLI cannot
 * guarantee JSON.
 */

/** A screenshot sent with a request, by its path on disk. */
export type ShotImage = { readonly path: string; readonly mediaType: string };

/**
 * One request. `context` is the large part every request of a run shares (the DSL, the step
 * library, the app's strings), so it goes first, where a provider can cache it; `prompt` is
 * the batch itself.
 */
export type LlmRequest = {
  readonly context: string;
  readonly prompt: string;
  readonly images: readonly ShotImage[];
  /** The JSON schema the answer must meet. */
  readonly schema: Readonly<Record<string, unknown>>;
  readonly maxOutputTokens: number;
};

export type LlmUsage = {
  readonly inputTokens: number;
  readonly cacheWriteTokens: number;
  readonly cacheReadTokens: number;
  readonly outputTokens: number;
};

export type LlmAnswer = {
  /** The answer as parsed JSON; checking its shape is the caller's job. */
  readonly output: unknown;
  /** What the request used, when the provider says. */
  readonly usage: LlmUsage | null;
  readonly model: string;
};

/** The order `--provider auto` tries the subscription CLIs in, unless the config gives one. */
export const DEFAULT_PROVIDER_ORDER = ['claude', 'codex', 'agy', 'gemini', 'kimi', 'grok'] as const;

/** A subscription has no per-token price; the API bills every token. */
export type Billing = 'subscription' | 'pay-per-token';

export const NO_USAGE: LlmUsage = {
  inputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  outputTokens: 0,
};

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
};

/** The media type of an image file by its extension, or null for anything else. */
export const imageMediaType = (path: string): string | null =>
  MEDIA_TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? null;

/** US dollars per million tokens. */
export type Price = {
  readonly input: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
  readonly output: number;
};

/** First-party API list prices (cache writes at the 5-minute rate). */
export const PRICES: Readonly<Record<string, Price>> = {
  'claude-opus-5-5': { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
};

/** A model the table does not know (a fallback, say) is priced as a dear one, never as free. */
const UNKNOWN_PRICE: Price = { input: 10, cacheWrite: 12.5, cacheRead: 0.25, output: 50 };

export const priceOf = (model: string): Price => PRICES[model] ?? UNKNOWN_PRICE;

/** What a request with this usage costs on the API, in US dollars. */
export const costOf = (model: string, usage: LlmUsage): number => {
  const price = priceOf(model);
  const tokens =
    usage.inputTokens * price.input +
    usage.cacheWriteTokens * price.cacheWrite +
    usage.cacheReadTokens * price.cacheRead +
    usage.outputTokens * price.output;
  return tokens / 1_000_000;
};

/**
 * A rough token count for providers with no counting endpoint (the subscription CLIs): about
 * four characters a token, and a flat allowance per image. Estimates only.
 */
export const IMAGE_TOKENS = 1_600;

export const estimateTokens = (request: Pick<LlmRequest, 'context' | 'prompt' | 'images'>) =>
  Math.ceil((request.context.length + request.prompt.length) / 4) +
  request.images.length * IMAGE_TOKENS;

const FENCED = /```(?:json)?\s*([\s\S]*?)```/;

const tryJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * JSON from a reply that may wrap it: the whole text, else a fenced block, else the span from
 * the first `{` to the last `}`. Undefined when none parses. For CLIs that cannot be held to
 * a schema; the caller still checks the shape.
 */
export const parseJsonLoosely = (text: string): unknown => {
  const fenced = FENCED.exec(text)?.[1];
  const braced = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  for (const candidate of [text.trim(), fenced, braced]) {
    if (!candidate) continue;
    const value = tryJson(candidate);
    if (value !== undefined) return value;
  }
  return undefined;
};
