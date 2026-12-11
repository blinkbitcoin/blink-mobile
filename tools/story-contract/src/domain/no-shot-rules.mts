import type { Requirement, RequirementKind } from './requirements.mts';
import type { NoShot } from './shots.mts';

/**
 * A consumer's rule for reading a requirement out of upstream's reason for having no
 * screenshot: when the reason contains `match` (any case), the story needs `requires`.
 * For example `{ match: 'BREEZ_API_KEY', requires: 'credentials:breez' }`.
 */
export type NoShotRule = { readonly match: string; readonly requires: RequirementKind };

export const noShotRequirements = (
  noShot: NoShot | null,
  rules: readonly NoShotRule[],
): Requirement[] => {
  if (noShot === null) return [];
  const reason = noShot.reason.toLowerCase();
  return rules
    .filter((rule) => reason.includes(rule.match.toLowerCase()))
    .map((rule) => ({ kind: rule.requires, reason: `no_shots.json mentions "${rule.match}"` }));
};
