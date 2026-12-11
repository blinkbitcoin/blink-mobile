import { contentHash } from '../domain/hash.mts';
import type { LlmAnswer, LlmRequest } from '../domain/llm.mts';
import { renderJson } from '../domain/manifest.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';

/*
 * Answers on disk, so a re-run asks nothing it has asked before: one JSON file per request,
 * named by the hash of everything that shapes the answer (the provider, its model and the
 * whole request). The directory is the consumer's and is meant to be ignored by git.
 */

export type CacheOptions = { readonly fs: FileSystem; readonly directory: string };

/** The cache key of a request to a provider and model. */
export const cacheKey = (proposer: LlmProposer, request: LlmRequest): string =>
  contentHash(JSON.stringify({ provider: proposer.name, model: proposer.model, request })).replace(
    'sha256:',
    '',
  );

export const cachedProposer = (proposer: LlmProposer, options: CacheOptions): LlmProposer => ({
  name: proposer.name,
  billing: proposer.billing,
  images: proposer.images,
  model: proposer.model,
  available: () => proposer.available(),
  countTokens: (request) => proposer.countTokens(request),
  propose: async (request) => {
    const file = `${options.directory}/${cacheKey(proposer, request)}.json`;
    const cached = await options.fs.read(file);
    if (cached !== null) return JSON.parse(toText(cached)) as LlmAnswer;
    const answer = await proposer.propose(request);
    await options.fs.write(file, toBytes(renderJson(answer)));
    return answer;
  },
});
