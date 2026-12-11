import type { Action } from './ir.mts';
import type { Requirement } from './requirements.mts';

/**
 * Why a step of a scenario has no plan yet: no definition matches it, the one that matches
 * declined it (its builder answered null), or its actions quote text the app does not have.
 */
export type PendingKind = 'unmatched' | 'declined' | 'unknown-text';

export type PendingStep = {
  /** The step with its effective keyword (`And` resolved), as `When I tap "Send"`. */
  readonly step: string;
  readonly kind: PendingKind;
  /** The text the app does not have, or the definition that declined; empty when unmatched. */
  readonly detail: string;
};

/**
 * What a resolver makes of a scenario: a plan, the steps it could not resolve, or nothing
 * to say (an override resolver with no override for it), so the next resolver is asked.
 */
export type Resolution =
  | {
      readonly kind: 'resolved';
      readonly actions: readonly Action[];
      readonly requirements: readonly Requirement[];
      /** Which resolver answered: `library`, or `override <file>`. */
      readonly by: string;
    }
  | { readonly kind: 'pending'; readonly steps: readonly PendingStep[] }
  | { readonly kind: 'abstain' };

export const ABSTAIN: Resolution = { kind: 'abstain' };

const PENDING_REASONS: Readonly<Record<PendingKind, (step: PendingStep) => string>> = {
  unmatched: (step) => `no step matches: ${step.step}`,
  declined: (step) => `${step.detail} has no plan for: ${step.step}`,
  'unknown-text': (step) => `text not in app: "${step.detail}" (${step.step})`,
};

export const describePending = (step: PendingStep): string => PENDING_REASONS[step.kind](step);
