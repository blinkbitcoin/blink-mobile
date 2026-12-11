import type { OverlayEntry, ScenarioFacts } from './classify.mts';
import { contentHash } from './hash.mts';
import { type NamespaceConfig, namespaceSet, namespaceSetProblem } from './namespaces.mts';

/*
 * The proposer's classify mode: the scenarios no rule or reviewed entry classifies, in
 * batches, each sent with the namespaces and what they mean, answered with the set of
 * namespaces the scenario runs in (empty when the model is unsure) and the reason, for every
 * scenario. Every answer is checked before it is written as a proposed overlay entry: the
 * scenario is one of the batch, every namespace one the config declares, the hash the
 * scenario's own.
 */

/** Scenarios per request: few enough to read each story whole, enough to fit the limits. */
export const CLASSIFY_BATCH_SIZE = 70;

export type ClassifyBatch = {
  readonly name: string;
  readonly scenarios: readonly ScenarioFacts[];
};

const batchName = (scenarios: readonly ScenarioFacts[]): string =>
  `namespaces-${contentHash(scenarios.map((item) => item.key).join('\n')).slice(7, 15)}`;

/** The scenarios, at most `top` of them, in batches of `size`. */
export const planClassifyBatches = (
  scenarios: readonly ScenarioFacts[],
  { top, size }: { readonly top: number; readonly size: number },
): ClassifyBatch[] => {
  const chosen = scenarios.slice(0, top);
  return Array.from({ length: Math.ceil(chosen.length / size) }, (_, index) => {
    const group = chosen.slice(index * size, (index + 1) * size);
    return { name: batchName(group), scenarios: group };
  });
};

const STRING = { type: 'string' };

export const CLASSIFY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['classifications'],
  properties: {
    classifications: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['scenario', 'namespaces', 'why'],
        properties: {
          scenario: STRING,
          namespaces: { type: 'array', items: STRING },
          why: STRING,
        },
      },
    },
  },
} as const;

export type Classified = {
  readonly scenario: string;
  /** Every namespace the scenario runs in; empty when the story does not say. */
  readonly namespaces: readonly string[];
  readonly why: string;
};

const isClassified = (value: unknown): value is Classified => {
  const fields = value as Partial<Record<keyof Classified, unknown>> | null;
  return (
    typeof fields?.scenario === 'string' &&
    Array.isArray(fields.namespaces) &&
    fields.namespaces.every((item) => typeof item === 'string') &&
    typeof fields.why === 'string'
  );
};

/** A model's answer as classifications; anything out of shape is null. */
export const parseClassifyOutput = (value: unknown): readonly Classified[] | null => {
  const list = (value as { classifications?: unknown } | null)?.classifications;
  return Array.isArray(list) && list.every(isClassified) ? list : null;
};

export type ClassifyCheck = {
  readonly valid: ReadonlyMap<string, OverlayEntry>;
  /** What was left out, and why: an unknown scenario or namespace, or the model unsure. */
  readonly rejected: readonly { readonly proposal: string; readonly reason: string }[];
};

const problemOf = (
  config: NamespaceConfig,
  scenarios: ReadonlyMap<string, ScenarioFacts>,
  item: Classified,
): string | null => {
  if (!scenarios.has(item.scenario)) return 'names no scenario of the batch';
  if (item.namespaces.length === 0) return 'the model is unsure';
  return namespaceSetProblem(config.values, item.namespaces);
};

/** The answers that check out, as overlay entries with the scenario's own hash, and the rest. */
export const checkClassifications = (
  config: NamespaceConfig,
  batch: ClassifyBatch,
  answers: readonly Classified[],
): ClassifyCheck => {
  const scenarios = new Map(batch.scenarios.map((item) => [item.key, item]));
  const valid = new Map<string, OverlayEntry>();
  const rejected: { proposal: string; reason: string }[] = [];
  for (const item of answers) {
    const problem =
      problemOf(config, scenarios, item) ?? (valid.has(item.scenario) ? 'answered twice' : null);
    if (problem !== null) {
      rejected.push({
        proposal: `${item.scenario}: [${item.namespaces.join(', ')}] (${item.why})`,
        reason: problem,
      });
      continue;
    }
    const { hash } = scenarios.get(item.scenario) as ScenarioFacts;
    valid.set(item.scenario, {
      namespaces: namespaceSet(config.values, item.namespaces),
      hash,
      why: item.why,
    });
  }
  return { valid, rejected };
};

/** An overlay file's content for the entries, as the overlay is written. */
export const renderOverlay = (comment: string, entries: ReadonlyMap<string, OverlayEntry>) => ({
  $comment: comment,
  scenarios: Object.fromEntries(entries),
});
