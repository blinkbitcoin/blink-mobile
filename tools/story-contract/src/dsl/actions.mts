import { fail } from '../domain/errors.mts';
import type { Action, FixtureParams, Selector, SwipeDirection } from '../domain/ir.mts';
import { type RequirementKind, requirementKind } from '../domain/requirements.mts';
import { regexError } from '../domain/text.mts';

/** Builders of the plan IR (`src/domain/ir.mts`), so a step library never spells an object. */

export const text = (value: string): Selector => ({ kind: 'text', value });
/** Runtime or fixture text (username, address, amount) exempt from static i18n string checks. */
export const dynamicText = (value: string): Selector => ({ kind: 'dynamicText', value });
/** Text that starts with the prefix, such as a label with an amount after it. */
export const textStartsWith = (prefix: string): Selector => ({
  kind: 'textStartsWith',
  value: prefix,
});
/**
 * Text the regular expression matches as a whole (any case), such as `Pay .+ sats`. The app
 * must have a string it matches as written, its placeholders included: `.+` where one is.
 */
export const textMatches = (pattern: string): Selector => {
  const why = regexError(pattern);
  if (why !== null) fail('usage', `textMatches(${JSON.stringify(pattern)}): ${why}`);
  return { kind: 'textMatches', value: pattern };
};
/** Runtime or fixture regex pattern exempt from static i18n string checks. */
export const dynamicTextMatches = (pattern: string): Selector => {
  const why = regexError(pattern);
  if (why !== null) fail('usage', `dynamicTextMatches(${JSON.stringify(pattern)}): ${why}`);
  return { kind: 'dynamicTextMatches', value: pattern };
};
/** An accessibility label (`accessibilityLabel` in React Native). */
export const a11y = (value: string): Selector => ({ kind: 'a11yLabel', value });
/** An id in a design export; no strategy resolves it yet (docs/roadmap.md). */
export const designId = (value: string): Selector => ({ kind: 'designId', value });

export const launch = ({
  clearState = true,
  stopApp,
}: {
  clearState?: boolean;
  stopApp?: boolean;
} = {}): Action => ({
  kind: 'launch',
  clearState,
  ...(stopApp === undefined ? {} : { stopApp }),
});
export const tap = (target: Selector): Action => ({ kind: 'tap', target });
/** Types into the focused field, or into `target` after tapping it. */
export const type = (value: string, target: Selector | null = null): Action => ({
  kind: 'type',
  text: value,
  target,
});
export const expectVisible = (target: Selector): Action => ({ kind: 'expectVisible', target });
export const expectNotVisible = (target: Selector): Action => ({
  kind: 'expectNotVisible',
  target,
});
/** Checks `target` is visible below `anchor` on screen. */
export const expectBelow = (target: Selector, anchor: Selector): Action => ({
  kind: 'expectBelow',
  target,
  anchor,
});
export const expectEnabled = (target: Selector, enabled = true): Action => ({
  kind: 'expectEnabled',
  target,
  enabled,
});
export const expectDisabled = (target: Selector): Action => expectEnabled(target, false);
/** Scrolls down once, or until `until` is on screen in `direction` (default down). */
export const scroll = (until: Selector | null = null, direction?: 'up' | 'down'): Action => ({
  kind: 'scroll',
  until,
  ...(direction === undefined ? {} : { direction }),
});
/** Swipes from `from` (a slider's handle), or across the screen when there is none. */
export const swipe = (direction: SwipeDirection, from: Selector | null = null): Action => ({
  kind: 'swipe',
  from,
  direction,
});
/**
 * Turns a switch on or off (a no-op when it already is), then checks it; `after`, what the app
 * asks for after the tap before the switch shows its new state (a PIN to set).
 */
export const setSwitch = (
  target: Selector,
  on: boolean,
  after: readonly Action[] = [],
): Action => ({
  kind: 'setSwitch',
  target,
  on,
  ...(after.length === 0 ? {} : { after }),
});
export const expectSwitch = (target: Selector, on: boolean | null = null): Action => ({
  kind: 'expectSwitch',
  target,
  on,
});
/** Takes the device off the network, or back on it; a flow that does is put back online when it ends. */
export const setNetwork = (online: boolean): Action => ({ kind: 'setNetwork', online });
export const back = (): Action => ({ kind: 'back' });
export const openLink = (url: string): Action => ({ kind: 'openLink', url });
export const background = (): Action => ({ kind: 'background' });

export const hideKeyboard = (): Action => ({ kind: 'hideKeyboard' });
export const wait = (ms: number): Action => ({ kind: 'wait', ms });
export const runFixture = (name: string, params: FixtureParams = {}): Action => ({
  kind: 'runFixture',
  name,
  params,
});
export const setDevSwitch = (name: string, on: boolean): Action => ({
  kind: 'setDevSwitch',
  name,
  on,
});

/** Requirement kinds by category, checked as they are built. */
export const device = (name: string): RequirementKind =>
  requirementKind(`physical-device:${name}`, 'device()');
export const backend = (name: string): RequirementKind =>
  requirementKind(`backend:${name}`, 'backend()');
export const credentials = (name: string): RequirementKind =>
  requirementKind(`credentials:${name}`, 'credentials()');
export const platform = (name: string): RequirementKind =>
  requirementKind(`platform:${name}`, 'platform()');
