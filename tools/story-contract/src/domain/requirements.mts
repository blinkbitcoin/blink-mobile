import { fail } from './errors.mts';

/*
 * The one vocabulary for what a scenario needs before it can run, shared by the step
 * library, the resolver, the reports and, later, the runner. A kind is `<category>:<name>`:
 *
 *   physical-device:camera | biometrics | nfc | wallet | …  only a real device has it
 *   backend:card | circles | …                              the backend must provide it
 *   credentials:breez | meawallet | …                       the build needs a secret
 *   platform:android | ios                                  only that platform has it
 */

export const REQUIREMENT_CATEGORIES = [
  'physical-device',
  'backend',
  'credentials',
  'platform',
] as const;

export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];

export type RequirementKind = `${RequirementCategory}:${string}`;

/** Something a scenario needs from the device, the backend or the build, and why. */
export type Requirement = { readonly kind: RequirementKind; readonly reason: string };

const KIND = new RegExp(`^(?:${REQUIREMENT_CATEGORIES.join('|')}):[a-z0-9][a-z0-9-]*$`);

export const isRequirementKind = (value: unknown): value is RequirementKind =>
  typeof value === 'string' && KIND.test(value);

/** The kind as typed, or a failure naming where it came from. */
export const requirementKind = (value: unknown, where: string): RequirementKind =>
  isRequirementKind(value)
    ? value
    : fail(
        'config',
        `${where}: "${String(value)}" is not a requirement (<${REQUIREMENT_CATEGORIES.join('|')}>:<name>)`,
      );

export const categoryOf = (kind: RequirementKind): RequirementCategory =>
  kind.slice(0, kind.indexOf(':')) as RequirementCategory;

export const nameOf = (kind: RequirementKind): string => kind.slice(kind.indexOf(':') + 1);

/** The requirements with each kind once, the first reason kept, in order. */
export const uniqueRequirements = (requirements: readonly Requirement[]): Requirement[] =>
  requirements.filter(
    (item, index) => requirements.findIndex((other) => other.kind === item.kind) === index,
  );
