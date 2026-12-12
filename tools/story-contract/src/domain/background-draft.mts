import { UNCLASSIFIED } from './namespaces.mts';
import type { StatusKind } from './status.mts';

/*
 * Drafting the Background a story lacks (`story-contract backgrounds`), for its author to
 * review and take upstream. A story whose every scenario runs in one namespace gets a
 * Background with that namespace's Given (`contract.background.givens`). Anything else is
 * left to a person, saying why: scenarios that run in more than one namespace (behaviour the
 * kinds of account share, which one Background cannot set), a scenario nothing classifies,
 * or a namespace the config gives no Given for.
 */

export const DRAFT_KINDS = ['valid', 'drafted', 'several', 'unclassified', 'no-given'] as const;

export type DraftKind = (typeof DRAFT_KINDS)[number];

export type Draft = {
  readonly id: string;
  readonly kind: DraftKind;
  /** The namespaces the story's scenarios run in, in the order first met. */
  readonly namespaces: readonly string[];
  /** The Given the drafted Background sets its namespace with; null unless drafted. */
  readonly given: string | null;
};

/** A story as drafting sees it: each scenario's namespaces, and whether it is invalid. */
export type DraftInput = {
  readonly id: string;
  readonly scenarios: readonly {
    readonly namespaces: readonly string[];
    readonly invalid: boolean;
  }[];
};

const kindOf = (input: DraftInput, namespaces: readonly string[], given: string | undefined) => {
  if (input.scenarios.every((scenario) => !scenario.invalid)) return 'valid';
  if (namespaces.includes(UNCLASSIFIED)) return 'unclassified';
  if (namespaces.length !== 1) return 'several';
  return given === undefined ? 'no-given' : 'drafted';
};

export const draftFor = (input: DraftInput, givens: ReadonlyMap<string, string>): Draft => {
  const namespaces = [...new Set(input.scenarios.flatMap((scenario) => scenario.namespaces))];
  const given = namespaces.length === 1 ? givens.get(String(namespaces[0])) : undefined;
  const kind = kindOf(input, namespaces, given);
  return { id: input.id, kind, namespaces, given: kind === 'drafted' ? String(given) : null };
};

const indentOf = (line: string): string => line.slice(0, line.length - line.trimStart().length);

/** Where a Feature's Background goes: before its first scenario, rule or tag line. */
const BODY = /^\s*(?:Scenario|Example|Rule:|@)/;
const BACKGROUND = /^\s*Background:/;

/**
 * A story's Gherkin with the Given first in its Background: added to the one it has, or in
 * a new Background before its first scenario, indented as that scenario is.
 */
export const withBackground = (gherkin: readonly string[], given: string): string[] => {
  const existing = gherkin.findIndex((line) => BACKGROUND.test(line));
  if (existing !== -1) {
    const indent = `${indentOf(String(gherkin[existing]))}  `;
    return [
      ...gherkin.slice(0, existing + 1),
      `${indent}Given ${given}`,
      ...gherkin.slice(existing + 1),
    ];
  }
  const first = gherkin.findIndex((line) => BODY.test(line));
  const at = first === -1 ? gherkin.length : first;
  const indent = first === -1 ? '  ' : indentOf(String(gherkin[first]));
  return [
    ...gherkin.slice(0, at),
    `${indent}Background:`,
    `${indent}  Given ${given}`,
    '',
    ...gherkin.slice(at),
  ];
};

const GHERKIN_OPEN = /^```gherkin\s*$/;
const FENCE_CLOSE = /^```\s*$/;

/** A story to patch in its area file: the line of its heading, and its drafted Given. */
export type Patch = { readonly line: number; readonly given: string };

/** The gherkin block under a heading: the lines between its fences, as indexes. */
const blockAfter = (lines: readonly string[], heading: number) => {
  const open = lines.findIndex((line, index) => index >= heading && GHERKIN_OPEN.test(line));
  const close = lines.findIndex((line, index) => index > open && FENCE_CLOSE.test(line));
  return { open, close };
};

/**
 * An area file with each patched story's Background drafted in. Patches go last line first,
 * so each one's line still holds when it is applied.
 */
export const patchArea = (text: string, patches: readonly Patch[]): string => {
  let lines = text.split('\n');
  for (const { line, given } of patches.toSorted((a, b) => b.line - a.line)) {
    const { open, close } = blockAfter(lines, line - 1);
    lines = [
      ...lines.slice(0, open + 1),
      ...withBackground(lines.slice(open + 1, close), given),
      ...lines.slice(close),
    ];
  }
  return lines.join('\n');
};

export type Rejected = { readonly id: string; readonly reason: string };

export type DraftResult = {
  readonly drafts: readonly Draft[];
  readonly rejected: readonly Rejected[];
  /** The area files written, relative to `out`. */
  readonly written: readonly string[];
  /** Variants by status now, and as they would be with the drafts in. */
  readonly before: Readonly<Partial<Record<StatusKind, number>>>;
  readonly after: Readonly<Partial<Record<StatusKind, number>>>;
};
