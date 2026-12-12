/*
 * Text a story names is matched whatever its case, as a person reads it, but a match only in
 * another case is worth knowing: the story or the app may have it wrong, and two texts that
 * differ only in case (a section heading "Security and Privacy" over its row "Security and
 * privacy") are told apart by it. So a flow prefers the text in the story's case, falls back
 * to any case under a label of its own, and the run warns for each fallback the flow took.
 */

const PREFIX = 'story-contract: case differs: ';

/** The label a flow's any-case fallback for the text runs under. */
export const caseLabel = (text: string): string => `${PREFIX}${JSON.stringify(text)}`;

/** Maestro's log line for a labelled command that ran: `<label> COMPLETED`. */
const RAN = new RegExp(`${PREFIX}("(?:[^"\\\\]|\\\\.)*") COMPLETED$`, 'gm');

/** The warnings a flow's log holds: each text it matched only in another case, once. */
export const caseWarnings = (log: string): string[] => [
  ...new Set(
    [...log.matchAll(RAN)].map(
      (match) =>
        `${JSON.parse(String(match[1])) as string} is on screen only in another case: matched ignoring case`,
    ),
  ),
];
