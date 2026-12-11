import type { Classified, ClassifyBatch } from '../domain/classification.mts';
import {
  CLASSIFY_SCHEMA,
  checkClassifications,
  parseClassifyOutput,
  renderOverlay,
} from '../domain/classification.mts';
import { StoryContractError } from '../domain/errors.mts';
import type { LlmRequest } from '../domain/llm.mts';
import { renderJson } from '../domain/manifest.mts';
import type { NamespaceConfig } from '../domain/namespaces.mts';
import { directoryOf } from '../domain/paths.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import { cacheKey } from './cached-proposer.mts';
import { proposedDir, rejectedFile, writeRejected } from './write-proposals.mts';

/*
 * `propose --mode classify`: the unclassified scenarios (and those whose reviewed entry went
 * stale), in batches, each sent with the namespaces and their meanings and the stories the
 * scenarios come from; each answered with a set of namespaces. The answers that
 * check out written as a proposed overlay file beside the overlay, for a person to review
 * and accept. Nothing is applied. A dry run builds every request and sends nothing.
 */

export type ClassifyDeps = {
  readonly fs: FileSystem;
  /** The provider, behind the answer cache and the ceiling. */
  readonly proposer: LlmProposer;
};

export type ClassifyWorkspace = {
  readonly config: NamespaceConfig;
  /** The imported stories' directory, and each story's feature file in it, by story id. */
  readonly outputDir: string;
  readonly features: ReadonlyMap<string, string>;
};

const RULES = `You classify the scenarios of a mobile app's user stories by the namespaces each one runs in: the kinds of account the app must be in when the scenario starts, so a test can set each one up first. The scenario is verified separately in every namespace you list, as its own test. You are given the namespaces with what each means, then the stories; answer for every scenario listed, by its key, with the list of its namespaces.

- Decide from the story's own words: its Feature line (the persona), its description, the scenario's Given steps and what the scenario does. Quote or name what decides it in why, in one sentence.
- A scenario that starts before an account exists on the device (the first launch, onboarding, creating, restoring or logging in to an account) runs in the namespace for no account, whatever kind it goes on to create.
- List several namespaces only when the behaviour is the same in each of them and nothing in the story ties it to one: each is then tested on its own. A story that names, or only makes sense for, one kind gets that one alone.
- Answer an empty list when the story does not say and you cannot tell from it: a wrong namespace is worse than none. Never invent a namespace.

Answer with JSON only, in the schema given.`;

/** The shared context: the rules and the namespaces with what they mean. */
export const classifyContext = (config: NamespaceConfig): string =>
  [
    RULES,
    '## Namespaces',
    [...config.values].map(([name, meaning]) => `- ${name}: ${meaning}`).join('\n'),
  ].join('\n\n');

const scenarioLine = (item: ClassifyBatch['scenarios'][number]): string =>
  `- ${item.key} (story ${item.key.slice(0, item.key.indexOf('--'))}): "${item.scenario}"`;

const storyIds = (batch: ClassifyBatch): string[] => [
  ...new Set(batch.scenarios.map((item) => item.key.slice(0, item.key.indexOf('--')))),
];

const storyBlock = async (deps: ClassifyDeps, ws: ClassifyWorkspace, id: string) => {
  const file = ws.features.get(id);
  const bytes = file === undefined ? null : await deps.fs.read(`${ws.outputDir}/${file}`);
  return `### ${id}\n\n\`\`\`gherkin\n${bytes === null ? '' : toText(bytes).trimEnd()}\n\`\`\``;
};

/** One batch as a request: its scenarios by key, then the stories they come from. */
export const classifyRequest = async (
  deps: ClassifyDeps,
  ws: ClassifyWorkspace,
  batch: ClassifyBatch,
): Promise<LlmRequest> => {
  const stories = await Promise.all(storyIds(batch).map((id) => storyBlock(deps, ws, id)));
  return {
    context: classifyContext(ws.config),
    prompt: [
      `# Batch ${batch.name}`,
      `## Scenarios to classify\n\n${batch.scenarios.map(scenarioLine).join('\n')}`,
      `## The stories they come from\n\n${stories.join('\n\n')}`,
    ].join('\n\n'),
    images: [],
    schema: CLASSIFY_SCHEMA,
    maxOutputTokens: 16_000,
  };
};

export type ClassifyOutcome = {
  readonly batch: string;
  readonly valid: number;
  readonly rejected: number;
  readonly files: readonly string[];
};

/** Where a batch's proposed overlay entries go: `proposed/` beside the overlay. */
export const proposedOverlayFile = (config: NamespaceConfig, batch: string): string =>
  `${proposedDir(directoryOf(config.overrides))}/${batch}.json`;

const COMMENT =
  'Proposed by story-contract propose --mode classify: review each entry against its story (edit or delete it), then story-contract accept <this file>.';

const writeBatch = async (
  deps: ClassifyDeps,
  ws: ClassifyWorkspace,
  { batch, answers }: { readonly batch: ClassifyBatch; readonly answers: readonly Classified[] },
): Promise<ClassifyOutcome> => {
  const { valid, rejected } = checkClassifications(ws.config, batch, answers);
  const file = proposedOverlayFile(ws.config, batch.name);
  if (valid.size > 0) await deps.fs.write(file, toBytes(renderJson(renderOverlay(COMMENT, valid))));
  const report = rejectedFile(directoryOf(ws.config.overrides), batch.name);
  const files = [
    ...(valid.size > 0 ? [file] : []),
    ...(await writeRejected(deps.fs, report, { batch: batch.name, rejected })),
  ];
  return { batch: batch.name, valid: valid.size, rejected: rejected.length, files };
};

const OUT_OF_SHAPE: Classified = {
  scenario: '(the whole answer)',
  namespaces: [],
  why: '',
};

const classifyBatch = async (deps: ClassifyDeps, ws: ClassifyWorkspace, batch: ClassifyBatch) => {
  const answer = await deps.proposer.propose(await classifyRequest(deps, ws, batch));
  return writeBatch(deps, ws, {
    batch,
    answers: parseClassifyOutput(answer.output) ?? [OUT_OF_SHAPE],
  });
};

export type ClassifyResult = {
  readonly batches: readonly ClassifyOutcome[];
  /** Why the run stopped before its last batch (a ceiling reached), or null. */
  readonly stopped: string | null;
};

const STOPS: ReadonlySet<string> = new Set(['budget', 'llm']);

/** Every batch in order; a ceiling or a failing provider stops the run, keeping what is written. */
export const runClassification = async (
  deps: ClassifyDeps,
  ws: ClassifyWorkspace,
  batches: readonly ClassifyBatch[],
): Promise<ClassifyResult> => {
  const done: ClassifyOutcome[] = [];
  for (const batch of batches) {
    try {
      done.push(await classifyBatch(deps, ws, batch));
    } catch (error) {
      if (!(error instanceof StoryContractError) || !STOPS.has(error.code)) throw error;
      return {
        batches: done,
        stopped: `${error.message}; ${batches.length - done.length} batches left`,
      };
    }
  }
  return { batches: done, stopped: null };
};

export type ClassifyEstimate = {
  readonly batch: string;
  readonly scenarios: number;
  readonly inputTokens: number;
  readonly cached: boolean;
};

/** A dry run's plan: per batch, its scenarios, its input tokens and whether it is cached. */
export const estimateClassification = async (
  deps: ClassifyDeps,
  ws: ClassifyWorkspace & { readonly cacheDir: string },
  batches: readonly ClassifyBatch[],
): Promise<ClassifyEstimate[]> => {
  const estimates: ClassifyEstimate[] = [];
  for (const batch of batches) {
    const request = await classifyRequest(deps, ws, batch);
    estimates.push({
      batch: batch.name,
      scenarios: batch.scenarios.length,
      inputTokens: await deps.proposer.countTokens(request),
      cached:
        (await deps.fs.read(`${ws.cacheDir}/${cacheKey(deps.proposer, request)}.json`)) !== null,
    });
  }
  return estimates;
};
