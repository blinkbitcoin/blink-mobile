import type { Requirement } from './requirements.mts';
import { escapeRegex } from './text.mts';

/**
 * The platform-neutral plan a scenario resolves to: what the resolver builds, what emitters
 * turn into flows and what runners execute. Nothing in it names a test tool.
 */

/**
 * How a step names what it acts on. `textStartsWith` and `textMatches` find text that is only
 * partly fixed (an amount, a name): a literal prefix, or a regular expression the whole text
 * must match. `designId` is the extension point for design exports.
 */
export type Selector =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'textStartsWith'; readonly value: string }
  | { readonly kind: 'textMatches'; readonly value: string }
  | { readonly kind: 'a11yLabel'; readonly value: string }
  | { readonly kind: 'designId'; readonly value: string };

/** Parameters of a fixture, as the fixture service receives them. */
export type FixtureParams = Readonly<Record<string, string>>;

export type Action =
  | { readonly kind: 'launch'; readonly clearState: boolean }
  | { readonly kind: 'tap'; readonly target: Selector }
  /** Types into the focused field, or into `target` after tapping it. */
  | { readonly kind: 'type'; readonly text: string; readonly target: Selector | null }
  | { readonly kind: 'expectVisible'; readonly target: Selector }
  | { readonly kind: 'expectNotVisible'; readonly target: Selector }
  | { readonly kind: 'expectEnabled'; readonly target: Selector; readonly enabled: boolean }
  /** Scrolls down once, or until `until` is on screen. */
  | { readonly kind: 'scroll'; readonly until: Selector | null }
  | { readonly kind: 'back' }
  | { readonly kind: 'openLink'; readonly url: string }
  | { readonly kind: 'background' }
  | { readonly kind: 'wait'; readonly ms: number }
  /** Brings the app's backend or device into a state, through the consumer's fixture service. */
  | { readonly kind: 'runFixture'; readonly name: string; readonly params: FixtureParams }
  | { readonly kind: 'setDevSwitch'; readonly name: string; readonly on: boolean };

export type ActionKind = Action['kind'];

/** The fields each action carries besides its kind, which an override's actions must have. */
export const ACTION_FIELDS: Readonly<Record<ActionKind, readonly string[]>> = {
  launch: ['clearState'],
  tap: ['target'],
  type: ['text', 'target'],
  expectVisible: ['target'],
  expectNotVisible: ['target'],
  expectEnabled: ['target', 'enabled'],
  scroll: ['until'],
  back: [],
  openLink: ['url'],
  background: [],
  wait: ['ms'],
  runFixture: ['name', 'params'],
  setDevSwitch: ['name', 'on'],
};

const SELECTOR_KINDS: ReadonlySet<string> = new Set([
  'text',
  'textStartsWith',
  'textMatches',
  'a11yLabel',
  'designId',
]);

export const isSelector = (value: unknown): value is Selector =>
  typeof value === 'object' &&
  value !== null &&
  SELECTOR_KINDS.has((value as { kind?: unknown }).kind as string) &&
  typeof (value as { value?: unknown }).value === 'string';

/** Every selector an action names, in field order. */
export const selectorsOf = (action: Action): Selector[] => Object.values(action).filter(isSelector);

/**
 * The regular expression (its source) a pattern selector stands for, which the whole text must
 * match; null for a selector that names its text exactly.
 */
export const selectorPattern = (selector: Selector): string | null => {
  if (selector.kind === 'textStartsWith') return `${escapeRegex(selector.value)}.*`;
  return selector.kind === 'textMatches' ? selector.value : null;
};

/** What the app's strings are looked up by: an exact text, or a pattern one of them matches. */
export type TextLookup = {
  readonly has: (text: string) => boolean;
  readonly matches: (pattern: RegExp) => boolean;
};

/** How each kind of selector is checked against the app's strings, and named when missing. */
const TEXT_CHECKS: Partial<
  Readonly<Record<Selector['kind'], (selector: Selector, lookup: TextLookup) => string | null>>
> = {
  text: ({ value }, lookup) => (lookup.has(value) ? null : value),
  a11yLabel: ({ value }, lookup) => (lookup.has(value) ? null : value),
  textStartsWith: (selector, lookup) =>
    lookup.matches(patternOf(selector)) ? null : `${selector.value}…`,
  textMatches: (selector, lookup) =>
    lookup.matches(patternOf(selector)) ? null : `/${selector.value}/`,
};

/** A pattern selector as a case-blind regular expression the whole text must match. */
export const patternOf = (selector: Selector): RegExp =>
  new RegExp(`^(?:${selectorPattern(selector) ?? escapeRegex(selector.value)})$`, 'is');

/**
 * The texts, accessibility labels and patterns the actions look for that the app does not
 * have, each once, in order; a pattern is named as `prefix…` or `/pattern/`.
 */
export const unknownTexts = (actions: readonly Action[], lookup: TextLookup): string[] => [
  ...new Set(
    actions
      .flatMap(selectorsOf)
      .flatMap((selector) => TEXT_CHECKS[selector.kind]?.(selector, lookup) ?? []),
  ),
];

/** The fixtures a plan's actions run, each name once, in order. */
export const fixturesOf = (actions: readonly Action[]): string[] => [
  ...new Set(actions.flatMap((action) => (action.kind === 'runFixture' ? [action.name] : []))),
];

export type ExecutionPlan = {
  readonly storyId: string;
  readonly area: string;
  /** The namespace it runs in (`namespaces.mts`), or null when the consumer has none. */
  readonly namespace: string | null;
  readonly scenario: string;
  /** The scenario's name as a file-name slug, unique within its story. */
  readonly slug: string;
  readonly scenarioHash: string;
  readonly actions: readonly Action[];
  readonly requirements: readonly Requirement[];
};
