import { StoryContractError } from '../domain/errors.mts';
import type { FixtureCatalog } from '../domain/fixture-catalog.mts';
import type { LlmRequest } from '../domain/llm.mts';
import type { Override } from '../domain/override.mts';
import { parseProposalOutput } from '../domain/proposal.mts';
import {
  batchScenarios,
  type PatternOrder,
  type PendingPattern,
  type ProposalBatch,
  pendingPatterns,
  planBatches,
} from '../domain/proposal-batches.mts';
import type { ImportSource } from '../domain/proposal-module.mts';
import { normalizeStep, type ScenarioOutcome } from '../domain/report.mts';
import type { StepDefinition } from '../domain/step-definition.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';
import type { StringCatalog } from '../ports/string-catalog.mts';
import { checkOverrides } from './check-overrides.mts';
import { checkSteps, type Rejected, type StepCheckDeps } from './check-steps.mts';
import { batchRequest, type RequestSetup } from './proposal-requests.mts';
import {
  moduleFile,
  type ProposalDirs,
  rejectedFile,
  writeOverrides,
  writeRejected,
  writeStepModule,
} from './write-proposals.mts';

/*
 * The LLM-assisted proposer: the pending patterns that would complete the most scenarios (or
 * the most frequent), in batches, each sent to the
 * provider with the shared context, its answer checked step by step and written for review.
 * Nothing is applied: `accept` moves a reviewed proposal into the library. A dry run builds
 * every request and estimates it, and sends nothing.
 */

export type ProposeDeps = StepCheckDeps & {
  /** The provider, behind the answer cache and the ceiling. */
  readonly proposer: LlmProposer;
  readonly renderOverride: (override: Override) => string;
};

export type ProposeWorkspace = {
  readonly dirs: ProposalDirs;
  readonly requests: Omit<RequestSetup, 'fs' | 'withImages'>;
  /** What a proposed module may import, by specifier from the proposed directory. */
  readonly sources: readonly ImportSource[];
  readonly live: readonly StepDefinition[];
  readonly catalog: StringCatalog;
  /** What the consumer's fixtures make, which overrides are held to; null: unchecked. */
  readonly fixtures: FixtureCatalog | null;
  readonly existingOverrides: ReadonlySet<string>;
  /** Every scenario's hash, by `<story id>--<slug>`. */
  readonly hashes: ReadonlyMap<string, string>;
  readonly outcomes: readonly ScenarioOutcome[];
};

export type BatchOptions = {
  readonly area: string | null;
  readonly top: number;
  readonly order: PatternOrder;
  /** Patterns a reviewer declined (`declined.mts`), left out of every batch. */
  readonly declined?: ReadonlySet<string>;
};

/** Patterns per request: enough to share the context, few enough to review at once. */
export const BATCH_SIZE = 10;

export const planProposals = (
  outcomes: readonly ScenarioOutcome[],
  { area, top, order, declined = new Set() }: BatchOptions,
): ProposalBatch[] =>
  planBatches(
    pendingPatterns(outcomes, area, order).filter((item) => !declined.has(item.pattern)),
    { top, size: BATCH_SIZE },
  );

/** The declined patterns still pending, and those no pending step has any more. */
export const declinedPending = (
  outcomes: readonly ScenarioOutcome[],
  declined: ReadonlySet<string>,
): { readonly skipped: number; readonly gone: readonly string[] } => {
  const pending = new Set(pendingPatterns(outcomes, null, 'frequency').map((item) => item.pattern));
  return {
    skipped: [...declined].filter((pattern) => pending.has(pattern)).length,
    gone: [...declined].filter((pattern) => !pending.has(pattern)),
  };
};

export const requestFor = (deps: ProposeDeps, ws: ProposeWorkspace, batch: ProposalBatch) =>
  batchRequest({ ...ws.requests, fs: deps.fs, withImages: deps.proposer.images }, batch);

export type BatchOutcome = {
  readonly batch: string;
  readonly steps: number;
  readonly overrides: number;
  readonly rejected: number;
  readonly files: readonly string[];
};

/** The batch's pending lines, each with the namespace of the first scenario it is pending in. */
const pendingLines = (ws: ProposeWorkspace, batch: ProposalBatch): Map<string, string | null> => {
  const patterns = new Set(batch.patterns.map((item: PendingPattern) => item.pattern));
  const lines = new Map<string, string | null>();
  for (const outcome of ws.outcomes)
    for (const { step } of outcome.pending)
      if (patterns.has(normalizeStep(step)) && !lines.has(step)) lines.set(step, outcome.namespace);
  return lines;
};

const header = (deps: ProposeDeps, batch: ProposalBatch): string[] => [
  `Proposed by story-contract propose (${deps.proposer.name}, ${deps.proposer.model}), batch ${batch.name}.`,
  'Not part of the step library until reviewed and accepted: story-contract accept <this file>.',
];

const scenarioHashes = (ws: ProposeWorkspace, batch: ProposalBatch) =>
  new Map(
    batchScenarios(batch).map((scenario) => [scenario.key, ws.hashes.get(scenario.key) ?? '']),
  );

type Run = { readonly deps: ProposeDeps; readonly ws: ProposeWorkspace };

const checkBatch = async ({ deps, ws }: Run, batch: ProposalBatch, output: unknown) => {
  const proposal = parseProposalOutput(output);
  const steps = await checkSteps(
    deps,
    {
      file: moduleFile(ws.dirs, batch.name),
      header: header(deps, batch),
      sources: ws.sources,
      live: ws.live,
      pendingLines: pendingLines(ws, batch),
    },
    proposal.steps,
  );
  const overrides = checkOverrides(
    {
      scenarios: scenarioHashes(ws, batch),
      existing: ws.existingOverrides,
      catalog: ws.catalog,
      fixtures: ws.fixtures,
    },
    proposal.overrides,
  );
  return { steps, overrides };
};

const writeBatch = async (
  { deps, ws }: Run,
  batch: ProposalBatch,
  checked: Awaited<ReturnType<typeof checkBatch>>,
): Promise<BatchOutcome> => {
  const { steps, overrides } = checked;
  const files = [
    ...(steps.module === null
      ? []
      : await writeStepModule(deps.fs, ws.dirs, {
          batch: batch.name,
          text: steps.module,
          steps: steps.valid,
        })),
    ...(await writeOverrides(deps.fs, ws.dirs.overrides, {
      valid: overrides.valid,
      render: deps.renderOverride,
    })),
    ...(await writeRejected(deps.fs, rejectedFile(ws.dirs.steps, batch.name), {
      batch: batch.name,
      rejected: steps.rejected,
    })),
    ...(await writeRejected(deps.fs, rejectedFile(ws.dirs.overrides, batch.name), {
      batch: batch.name,
      rejected: overrides.rejected,
    })),
  ];
  return {
    batch: batch.name,
    steps: steps.valid.length,
    overrides: overrides.valid.length,
    rejected: steps.rejected.length + overrides.rejected.length,
    files,
  };
};

/** A batch whose answer is unusable as a whole: the reason, kept as its rejected file. */
const failedBatch = async ({ deps, ws }: Run, batch: ProposalBatch, error: StoryContractError) => {
  const rejected: Rejected[] = [{ proposal: `batch ${batch.name}`, reason: error.message }];
  const files = await writeRejected(deps.fs, rejectedFile(ws.dirs.steps, batch.name), {
    batch: batch.name,
    rejected,
  });
  return { batch: batch.name, steps: 0, overrides: 0, rejected: 1, files };
};

const proposeBatch = async (run: Run, batch: ProposalBatch) => {
  const { deps, ws } = run;
  const request: LlmRequest = await requestFor(deps, ws, batch);
  const answer = await deps.proposer.propose(request);
  try {
    return await writeBatch(run, batch, await checkBatch(run, batch, answer.output));
  } catch (error) {
    if (!(error instanceof StoryContractError) || error.code !== 'invalid-proposal') throw error;
    return failedBatch(run, batch, error);
  }
};

export type ProposeResult = {
  readonly batches: readonly BatchOutcome[];
  /** Why the run stopped before its last batch (a ceiling reached), or null. */
  readonly stopped: string | null;
};

/** A ceiling, or a provider that fails (out of quota, say): the batches after it would too. */
const STOPS: ReadonlySet<string> = new Set(['budget', 'llm']);

/** Every batch in order; a ceiling or a failing provider stops the run, and what was done so far stays written. */
export const runProposals = async (
  deps: ProposeDeps,
  ws: ProposeWorkspace,
  batches: readonly ProposalBatch[],
): Promise<ProposeResult> => {
  const done: BatchOutcome[] = [];
  for (const batch of batches) {
    try {
      done.push(await proposeBatch({ deps, ws }, batch));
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
