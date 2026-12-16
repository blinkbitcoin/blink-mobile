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
  /** Runtime/fixture text (username, address, amount) not checked against static i18n strings. */
  | { readonly kind: 'dynamicText'; readonly value: string }
  | { readonly kind: 'textStartsWith'; readonly value: string }
  | { readonly kind: 'textMatches'; readonly value: string }
  /** Runtime/fixture regex pattern exempt from static i18n string checks. */
  | { readonly kind: 'dynamicTextMatches'; readonly value: string }
  | { readonly kind: 'a11yLabel'; readonly value: string }
  | { readonly kind: 'designId'; readonly value: string };

/** Which way a swipe moves. */
export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

/** Parameters of a fixture, as the fixture service receives them. */
export type FixtureParams = Readonly<Record<string, string>>;

export type Action =
  | { readonly kind: 'launch'; readonly clearState: boolean; readonly stopApp?: boolean }
  | { readonly kind: 'tap'; readonly target: Selector }
  /** Types into the focused field, or into `target` after tapping it. */
  | { readonly kind: 'type'; readonly text: string; readonly target: Selector | null }
  | { readonly kind: 'expectVisible'; readonly target: Selector }
  | { readonly kind: 'expectNotVisible'; readonly target: Selector }
  /** Checks `target` is visible below `anchor` on screen. */
  | { readonly kind: 'expectBelow'; readonly target: Selector; readonly anchor: Selector }
  | { readonly kind: 'expectEnabled'; readonly target: Selector; readonly enabled: boolean }
  /** Scrolls down once, or until `until` is on screen in `direction` (default down). */
  | { readonly kind: 'scroll'; readonly until: Selector | null; readonly direction?: 'up' | 'down' }
  /** Swipes from `from` (a slider's handle), or across the screen (a list pulled down). */
  | { readonly kind: 'swipe'; readonly from: Selector | null; readonly direction: SwipeDirection }
  /**
   * Turns the switch `target` names on or off, unless it is already, then checks it is. `after`
   * is what the app asks for after the tap and before the switch shows its new state, such as
   * a PIN to set; absent when it asks nothing.
   */
  | {
      readonly kind: 'setSwitch';
      readonly target: Selector;
      readonly on: boolean;
      readonly after?: readonly Action[];
    }
  /** Checks the switch `target` names is on, off, or present in either state (`null`). */
  | { readonly kind: 'expectSwitch'; readonly target: Selector; readonly on: boolean | null }
  /** Takes the device off the network (airplane mode), or back on it. */
  | { readonly kind: 'setNetwork'; readonly online: boolean }
  | { readonly kind: 'back' }
  | { readonly kind: 'openLink'; readonly url: string }
  | { readonly kind: 'background' }
  /** Closes the on-screen keyboard, which can cover what the next step taps. */
  | { readonly kind: 'hideKeyboard' }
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
  expectBelow: ['target', 'anchor'],
  expectEnabled: ['target', 'enabled'],
  scroll: ['until'],
  swipe: ['from', 'direction'],
  setSwitch: ['target', 'on'],
  expectSwitch: ['target', 'on'],
  setNetwork: ['online'],
  back: [],
  openLink: ['url'],
  background: [],
  hideKeyboard: [],
  wait: ['ms'],
  runFixture: ['name', 'params'],
  setDevSwitch: ['name', 'on'],
};

const SELECTOR_KINDS: ReadonlySet<string> = new Set([
  'text',
  'dynamicText',
  'textStartsWith',
  'textMatches',
  'dynamicTextMatches',
  'a11yLabel',
  'designId',
]);

export const isSelector = (value: unknown): value is Selector =>
  typeof value === 'object' &&
  value !== null &&
  SELECTOR_KINDS.has((value as { kind?: unknown }).kind as string) &&
  typeof (value as { value?: unknown }).value === 'string';

/** Every selector an action names, in field order. */
export const selectorsOf = (action: Action): Selector[] => [
  ...Object.values(action).filter(isSelector),
  // What a switch asks for after its tap names texts of its own, checked as any step's are.
  ...(action.kind === 'setSwitch' ? (action.after ?? []).flatMap(selectorsOf) : []),
];

/**
 * The regular expression (its source) a pattern selector stands for, which the whole text must
 * match; null for a selector that names its text exactly.
 */
export const selectorPattern = (selector: Selector): string | null => {
  if (selector.kind === 'textStartsWith') return `${escapeRegex(selector.value)}.*`;
  return selector.kind === 'textMatches' || selector.kind === 'dynamicTextMatches'
    ? selector.value
    : null;
};

/** What the app's strings are looked up by: an exact text, or a pattern one of them matches. */
export type TextLookup = {
  readonly has: (text: string) => boolean;
  readonly matches: (pattern: RegExp) => boolean;
};

/** A prefix's own words: its trailing punctuation and spaces dropped (`Language: ` → `Language`). */
const prefixWords = (prefix: string): string => prefix.replace(/[^\p{L}\p{N}]+$/u, '');

/** The literal text a pattern is apart from a leading or trailing `.*`, or null when it has more. */
const literalOf = (pattern: string): string | null => {
  const core = pattern.replace(/^\.\*/, '').replace(/\.\*$/, '');
  return /(?<!\\)[.*+?^${}()|[\]]/.test(core) ? null : core.replace(/\\(.)/g, '$1');
};

/**
 * Whether the app has the prefix: one of its strings, as written, starts with it, or it is
 * one of the app's texts followed by punctuation (a Settings row's `Language: ` before its
 * value).
 */
const hasPrefix = (prefix: string, lookup: TextLookup): boolean =>
  lookup.matches(patternOf({ kind: 'textStartsWith', value: prefix })) ||
  (prefixWords(prefix) !== '' && lookup.has(prefixWords(prefix)));

/**
 * Whether the app has the pattern: one of its strings, as written, matches it, or it is one
 * of the app's texts with `.*` before or after it (`.*Level ONE`: text ending in it).
 */
const hasPattern = (pattern: string, lookup: TextLookup): boolean => {
  if (lookup.matches(patternOf({ kind: 'textMatches', value: pattern }))) return true;
  const literal = literalOf(pattern);
  return literal !== null && literal !== '' && lookup.has(literal);
};

/** How each kind of selector is checked against the app's strings, and named when missing. */
const TEXT_CHECKS: Partial<
  Readonly<Record<Selector['kind'], (selector: Selector, lookup: TextLookup) => string | null>>
> = {
  text: ({ value }, lookup) => (lookup.has(value) ? null : value),
  a11yLabel: ({ value }, lookup) => (lookup.has(value) ? null : value),
  textStartsWith: ({ value }, lookup) => (hasPrefix(value, lookup) ? null : `${value}…`),
  textMatches: ({ value }, lookup) => (hasPattern(value, lookup) ? null : `/${value}/`),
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

/** The fixture a plan's variant starts in (`namespaces.mts`); null for none. */
export type PlanFixture = { readonly name: string; readonly params: FixtureParams } | null;

/** One variant of a scenario: the scenario as it runs in one namespace. */
export type ExecutionPlan = {
  readonly storyId: string;
  readonly area: string;
  /** The namespace it runs in (`namespaces.mts`), or null when the consumer has none. */
  readonly namespace: string | null;
  /** The state its fixture brings the app into first (phase 3), or null. */
  readonly fixture: PlanFixture;
  readonly scenario: string;
  /** The scenario's name as a file-name slug, unique within its story. */
  readonly slug: string;
  readonly scenarioHash: string;
  readonly actions: readonly Action[];
  readonly requirements: readonly Requirement[];
};

/**
 * Whether the app is still where a launch leaves it after these actions, given whether it was
 * before: a launch puts it back at the start; a tap, typing, a scroll, Back, a link or going
 * to the background moves it; checks, waits, fixtures and switches leave it where it is.
 */
const MOVES: ReadonlySet<ActionKind> = new Set([
  'tap',
  'type',
  'scroll',
  'back',
  'openLink',
  'background',
]);

export const stillAtStart = (atStart: boolean, actions: readonly Action[]): boolean =>
  actions.reduce(
    (at, action) => (action.kind === 'launch' ? true : at && !MOVES.has(action.kind)),
    atStart,
  );

/**
 * Whether something on the screen the app is on has been seen to show since it last moved:
 * what makes a check that something is absent mean anything, since anything is absent from a
 * screen still drawing. A check that something shows (or is enabled) proves it; a launch or
 * a move takes the proof away.
 */
export type Proof = { readonly proven: boolean; readonly unproven: Action | null };

const PROVES: ReadonlySet<ActionKind> = new Set(['expectVisible', 'expectBelow', 'expectEnabled']);

const nextProof = (proof: Proof, action: Action): Proof => {
  if (action.kind === 'launch' || MOVES.has(action.kind)) return { ...proof, proven: false };
  if (PROVES.has(action.kind)) return { ...proof, proven: true };
  const unproven = action.kind === 'expectNotVisible' && !proof.proven ? action : null;
  return { proven: proof.proven, unproven: proof.unproven ?? unproven };
};

/** The proof after the actions, and the first absence check none came before. */
export const proofAfter = (proven: boolean, actions: readonly Action[]): Proof =>
  actions.reduce(nextProof, { proven, unproven: null });
