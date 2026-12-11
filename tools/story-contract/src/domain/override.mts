import { fail } from './errors.mts';
import { ACTION_FIELDS, type Action, type ActionKind } from './ir.mts';
import { type Requirement, requirementKind } from './requirements.mts';

/**
 * A reviewed plan for a scenario the step library cannot resolve, written by a person (or
 * proposed by the LLM resolver and reviewed). It is pinned to the scenario's content hash:
 * once the scenario changes upstream, the override is stale and compiling fails until
 * someone reviews it again.
 *
 *   # overrides/send-001--pay-an-invoice.yaml
 *   hash: sha256:…                      # the scenario's hash in index.json
 *   requires: [physical-device:camera]  # optional
 *   actions:
 *     - { kind: launch, clearState: true }
 *     - { kind: tap, target: { kind: text, value: Send } }
 */
export type Override = {
  /** The file name, `<story id>--<scenario slug>.yaml`. */
  readonly file: string;
  readonly hash: string;
  readonly actions: readonly Action[];
  readonly requirements: readonly Requirement[];
};

type Fields = Readonly<Record<string, unknown>>;

const invalid = (file: string, why: string): never => fail('invalid-override', `${file}: ${why}`);

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listOf = (file: string, value: unknown, key: string): readonly unknown[] => {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : invalid(file, `${key} must be a list`);
};

const toAction = (file: string, value: unknown, index: number): Action => {
  const where = `action ${index + 1}`;
  if (!isRecord(value)) return invalid(file, `${where} must be a mapping`);
  const fields = ACTION_FIELDS[value.kind as ActionKind] as readonly string[] | undefined;
  if (fields === undefined) return invalid(file, `${where} has an unknown kind "${value.kind}"`);
  const missing = fields.filter((field) => !(field in value));
  if (missing.length > 0)
    return invalid(file, `${where} (${value.kind}) needs ${missing.join(', ')}`);
  return value as Action;
};

/** A list of IR actions as an override (or a proposal) spells them; `where` names it in errors. */
export const parseActions = (where: string, raw: unknown): Action[] =>
  listOf(where, raw, 'actions').map((value, index) => toAction(where, value, index));

export const parseOverride = (file: string, raw: unknown): Override => {
  if (!isRecord(raw)) return invalid(file, 'expected a mapping');
  const { hash } = raw;
  if (typeof hash !== 'string' || !hash.startsWith('sha256:'))
    return invalid(file, 'needs the scenario hash it was reviewed against (hash: sha256:…)');
  const actions = parseActions(file, raw.actions);
  if (actions.length === 0) return invalid(file, 'needs at least one action');
  const requirements = listOf(file, raw.requires, 'requires').map((kind) => ({
    kind: requirementKind(kind, file),
    reason: `override ${file}`,
  }));
  return { file, hash, actions, requirements };
};
