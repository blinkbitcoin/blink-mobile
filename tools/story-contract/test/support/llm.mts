import type { Billing, LlmAnswer, LlmRequest } from '../../src/domain/llm.mts';
import { PROPOSAL_SCHEMA } from '../../src/domain/proposal.mts';
import type { LlmProposer } from '../../src/ports/llm-proposer.mts';
import type { Availability } from '../../src/ports/story-source.mts';

export type FakeProposer = LlmProposer & { readonly requests: LlmRequest[] };

export type FakeOptions = {
  readonly name?: string;
  readonly billing?: Billing;
  readonly images?: boolean;
  readonly model?: string;
  readonly availability?: Availability;
  readonly tokens?: number;
  /** Answers in order; a function answers from the request; an Error is thrown. */
  readonly answers?: readonly (LlmAnswer | Error | ((request: LlmRequest) => LlmAnswer))[];
};

export const answer = (output: unknown, usage: LlmAnswer['usage'] = null): LlmAnswer => ({
  output,
  usage,
  model: 'claude-opus-5-5',
});

/** A proposer answering from a script, recording every request; no network, no process. */
export const fakeProposer = (options: FakeOptions = {}): FakeProposer => {
  const requests: LlmRequest[] = [];
  const queue = [...(options.answers ?? [])];
  return {
    requests,
    name: options.name ?? 'fake',
    billing: options.billing ?? 'subscription',
    images: options.images ?? true,
    model: options.model ?? 'claude-opus-5-5',
    available: async () => options.availability ?? { ok: true },
    countTokens: async () => options.tokens ?? 1_000,
    propose: async (request) => {
      requests.push(request);
      const next = queue.shift() ?? answer({ steps: [], overrides: [] });
      if (next instanceof Error) throw next;
      return typeof next === 'function' ? next(request) : next;
    },
  };
};

export const request = (overrides: Partial<LlmRequest> = {}): LlmRequest => ({
  context: 'context',
  prompt: 'prompt',
  images: [],
  schema: PROPOSAL_SCHEMA,
  maxOutputTokens: 1_000,
  ...overrides,
});
