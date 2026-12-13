import { categoryOf, nameOf, type Requirement, type RequirementCategory } from './requirements.mts';

/**
 * Where a scenario variant stands. Compiling gives `ready`, `pending`, `blocked`,
 * `device-only`, `invalid` when the story breaks a rule the consumer sets for stories
 * (`background.mts`), or `needs-review` when a reviewed entry for it went stale (`review.mts`); a
 * run (later phases) gives `green`, `red` or `device-only-skipped`.
 */
export type StatusKind =
  | 'ready'
  | 'pending'
  | 'blocked'
  | 'device-only'
  | 'needs-review'
  /** The story breaks a rule the consumer sets for stories (a Background it requires). */
  | 'invalid'
  | 'green'
  | 'red'
  | 'device-only-skipped';

export type Status = { readonly kind: StatusKind; readonly reason: string };

type Held = 'blocked' | 'device-only';

/** What a requirement of each category makes of a resolved scenario on the target platform. */
const CATEGORY_STATUS: Readonly<
  Record<RequirementCategory, (name: string, platform: string) => Held | null>
> = {
  'physical-device': () => 'device-only',
  backend: () => 'blocked',
  credentials: () => 'blocked',
  platform: (name, platform) => (name === platform ? null : 'blocked'),
};

/** Blocked wins over device-only: a real device does not bring a missing backend. */
const RANK: readonly Held[] = ['blocked', 'device-only'];

/**
 * The status of a resolved scenario: ready, or held by its requirements (named in the reason).
 * A requirement the consumer says its setup has (`contract.available`) holds nothing.
 */
export const resolvedStatus = (
  requirements: readonly Requirement[],
  platform: string,
  available: ReadonlySet<string> = new Set(),
): Status => {
  const held = requirements.map((requirement) => ({
    kind: requirement.kind,
    status: available.has(requirement.kind)
      ? null
      : CATEGORY_STATUS[categoryOf(requirement.kind)](nameOf(requirement.kind), platform),
  }));
  const worst = RANK.find((status) => held.some((item) => item.status === status));
  if (worst === undefined) return { kind: 'ready', reason: '' };
  const kinds = held.filter((item) => item.status === worst).map((item) => item.kind);
  return { kind: worst, reason: `needs ${kinds.join(', ')}` };
};
