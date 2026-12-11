import type { Billing, LlmAnswer, LlmRequest } from '../domain/llm.mts';
import type { Availability } from './story-source.mts';

/**
 * A model that answers a proposal request with JSON: a subscription CLI run headless, or the
 * pay-per-token API. The core picks one and never knows which.
 */
export interface LlmProposer {
  /** The provider's name, as `--provider` takes it (`claude`, `codex`, `anthropic-api`, …). */
  readonly name: string;
  readonly billing: Billing;
  /** Whether screenshots reach the model; without, the batch goes as text alone. */
  readonly images: boolean;
  /** The model it asks, or the CLI's own default. */
  readonly model: string;
  /** Whether it can run now: installed and signed in, never prompting. Prints no secret. */
  available(): Promise<Availability>;
  /** The request's input tokens: counted where the provider can, estimated otherwise. */
  countTokens(request: LlmRequest): Promise<number>;
  propose(request: LlmRequest): Promise<LlmAnswer>;
}
