import { fail } from '../domain/errors.mts';
import type { Billing } from '../domain/llm.mts';
import { listLines } from '../domain/text.mts';
import type { LlmProposer } from '../ports/llm-proposer.mts';

/*
 * Which provider answers: `auto` takes the first subscription CLI that is installed and
 * signed in, in the order given, and falls back to a pay-per-token one only when no CLI is
 * available; a name forces that provider.
 */

export const AUTO = 'auto';

export type Detection = {
  readonly name: string;
  readonly billing: Billing;
  readonly ok: boolean;
  readonly reason: string;
};

export type ProviderChoice = {
  readonly proposer: LlmProposer;
  readonly detected: readonly Detection[];
};

const detect = async (proposer: LlmProposer): Promise<Detection> => {
  const availability = await proposer.available();
  return {
    name: proposer.name,
    billing: proposer.billing,
    ok: availability.ok,
    reason: availability.ok ? 'available' : availability.reason,
  };
};

const describe = (detected: readonly Detection[]): string =>
  listLines(detected.map((item) => `${item.name} (${item.billing}): ${item.reason}`));

const BILLING_ORDER: readonly Billing[] = ['subscription', 'pay-per-token'];

const firstAvailable = (detected: readonly Detection[]): Detection | undefined =>
  BILLING_ORDER.map((billing) => detected.find((item) => item.ok && item.billing === billing)).find(
    (item) => item !== undefined,
  );

export const selectProvider = async (
  proposers: readonly LlmProposer[],
  wanted: string,
): Promise<ProviderChoice> => {
  const names = proposers.map((proposer) => proposer.name);
  if (wanted !== AUTO && !names.includes(wanted))
    fail('usage', `no provider "${wanted}"; one of: ${[AUTO, ...names].join(', ')}`);
  const detected = await Promise.all(proposers.map(detect));
  const chosen = firstAvailable(detected.filter((item) => wanted === AUTO || item.name === wanted));
  if (chosen === undefined)
    fail('llm', `no LLM provider is available for "${wanted}":\n${describe(detected)}`);
  const proposer = proposers[names.indexOf(chosen.name)] as LlmProposer;
  return { proposer, detected };
};

/** The detection as lines for the log: what was found, and which one answers. */
export const detectionLines = ({ proposer, detected }: ProviderChoice): string[] => [
  `LLM providers detected:\n${describe(detected)}`,
  `using ${proposer.name} (${proposer.billing}, model ${proposer.model})`,
];
