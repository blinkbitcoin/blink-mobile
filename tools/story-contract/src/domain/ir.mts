import type { Requirement } from './requirements.mts';

/**
 * The platform-neutral plan a scenario resolves to: what the resolver builds, what emitters
 * turn into flows and what runners execute. Nothing in it names a test tool.
 */

/** How a step names what it acts on. `designId` is the extension point for design exports. */
export type Selector =
  | { readonly kind: 'text'; readonly value: string }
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

const SELECTOR_KINDS: ReadonlySet<string> = new Set(['text', 'a11yLabel', 'designId']);

export const isSelector = (value: unknown): value is Selector =>
  typeof value === 'object' &&
  value !== null &&
  SELECTOR_KINDS.has((value as { kind?: unknown }).kind as string) &&
  typeof (value as { value?: unknown }).value === 'string';

/** Every selector an action names, in field order. */
export const selectorsOf = (action: Action): Selector[] => Object.values(action).filter(isSelector);

const CHECKED_SELECTORS: ReadonlySet<string> = new Set(['text', 'a11yLabel']);

/**
 * The texts and accessibility labels the actions look for that the app does not have, each
 * once, in order: what `has` (the app's string catalog) does not know.
 */
export const unknownTexts = (
  actions: readonly Action[],
  has: (text: string) => boolean,
): string[] => [
  ...new Set(
    actions
      .flatMap(selectorsOf)
      .filter((selector) => CHECKED_SELECTORS.has(selector.kind) && !has(selector.value))
      .map((selector) => selector.value),
  ),
];

/** The fixtures a plan's actions run, each name once, in order. */
export const fixturesOf = (actions: readonly Action[]): string[] => [
  ...new Set(actions.flatMap((action) => (action.kind === 'runFixture' ? [action.name] : []))),
];

export type ExecutionPlan = {
  readonly storyId: string;
  readonly area: string;
  readonly scenario: string;
  /** The scenario's name as a file-name slug, unique within its story. */
  readonly slug: string;
  readonly scenarioHash: string;
  readonly actions: readonly Action[];
  readonly requirements: readonly Requirement[];
};
