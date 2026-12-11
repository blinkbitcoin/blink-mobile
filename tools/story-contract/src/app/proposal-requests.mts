import type { LlmRequest } from '../domain/llm.mts';
import type { ManifestEntry } from '../domain/manifest.mts';
import { PROPOSAL_SCHEMA } from '../domain/proposal.mts';
import { batchScenarios, type ProposalBatch } from '../domain/proposal-batches.mts';
import { toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import { type BatchStory, batchImages, renderBatchPrompt } from './proposal-prompt.mts';

/** One batch as a request: its stories read from the imported tree, screenshots if taken. */

/** The most screenshots one batch sends, and the most a model may write back. */
export const MAX_IMAGES = 6;
export const MAX_OUTPUT_TOKENS = 32_000;

export type RequestSetup = {
  readonly fs: FileSystem;
  /** The imported stories' directory: feature files and shots, relative to it. */
  readonly outputDir: string;
  readonly entries: ReadonlyMap<string, ManifestEntry>;
  readonly context: string;
  readonly withImages: boolean;
};

const isLocal = (shot: string): boolean => !shot.includes('://');

const readStory = async (setup: RequestSetup, entry: ManifestEntry): Promise<BatchStory> => {
  const bytes = await setup.fs.read(`${setup.outputDir}/${entry.file}`);
  const present = await Promise.all(
    entry.shots
      .filter(isLocal)
      .map(async (shot) =>
        (await setup.fs.read(`${setup.outputDir}/${shot}`)) === null ? [] : [shot],
      ),
  );
  return {
    id: entry.id,
    feature: bytes === null ? '' : toText(bytes),
    shots: present.flat(),
  };
};

export const batchRequest = async (
  setup: RequestSetup,
  batch: ProposalBatch,
): Promise<LlmRequest> => {
  const ids = [...new Set(batchScenarios(batch).map((scenario) => scenario.storyId))];
  const entries = ids.flatMap((id) => setup.entries.get(id) ?? []);
  const stories = await Promise.all(entries.map((entry) => readStory(setup, entry)));
  const images = setup.withImages ? batchImages(stories, setup.outputDir, MAX_IMAGES) : [];
  return {
    context: setup.context,
    prompt: renderBatchPrompt({ batch, stories, images, withImages: setup.withImages }),
    images,
    schema: PROPOSAL_SCHEMA,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
  };
};
