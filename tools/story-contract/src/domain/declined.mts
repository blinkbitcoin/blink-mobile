import { fail } from './errors.mts';

/*
 * Step patterns a reviewer declined to take from a proposal, each with why
 * (`contract.declinedPatterns`): `propose` leaves them out of its batches, so the model is not
 * asked again for what was turned down, such as a check weaker than its words. Each pattern is
 * written as `pending-steps.md` prints it, quoted text as "X". Taking an entry out asks again.
 */

export type Declined = ReadonlyMap<string, string>;

export const NO_DECLINED: Declined = new Map();

/** The file's content: `{ "<pattern>": "<why it was declined>" }`; a missing file declines none. */
export const parseDeclined = (raw: unknown, file: string): Declined => {
  if (raw === null) return NO_DECLINED;
  if (typeof raw !== 'object' || Array.isArray(raw))
    return fail('config', `${file} must map each declined pattern to why`);
  return new Map(
    Object.entries(raw as Record<string, unknown>).map(([pattern, why]) =>
      typeof why === 'string' && why !== ''
        ? [pattern, why]
        : fail('config', `${file}: "${pattern}" needs the reason it was declined`),
    ),
  );
};
