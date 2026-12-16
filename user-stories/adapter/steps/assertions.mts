// What a person sees: text on screen, toasts, modals, screens, and the state of a button.
import {
  a11y,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  step,
  Then,
  tap,
  text,
  textMatches,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';
import { composedText } from '../composed-text.mts';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lines the app prefixes with an icon/emoji or leading sentence in the same Text node. */
const PREFIXED_VISIBLE = new Set([
  appString('AccountScreen.fundsMoreThan5Dollars'),
  appString('TwoFactorEnforcement.dismissTwoMore'),
  appString('TwoFactorEnforcement.dismissOneMore'),
  appString('TwoFactorEnforcement.dismissLast'),
]);
const visible = (...labels: string[]) =>
  labels.map((label) =>
    expectVisible(
      PREFIXED_VISIBLE.has(label) ? textMatches(`.*${escapeRegex(label)}`) : text(label),
    ),
  );
const shows = (label: string) => visible(label);
/** BlinkToast merges title + message into accessibilityLabel ("Success. <message>"). */
const toast = (label: string) => [
  expectVisible(textMatches(`(.*\\. )?${escapeRegex(label)}[\\s\\S]*`)),
];
const dynamicToast = (label: string) => [
  expectVisible(dynamicTextMatches(`(.*\\. )?${escapeRegex(label)}[\\s\\S]*`)),
];
/** A row the app composes from its label and value ("Language: Español"). */
const reads = (label: string) => composedText(label).map((selector) => expectVisible(selector));
/** Get Started's unique logo accessibility label plus its Create button (unlike Login). */
const getStarted = () => [
  expectVisible(a11y(appString('GetStartedScreen.logoLabel'))),
  expectVisible(text(appString('GetStartedScreen.createAccount'))),
];
/** Send to screen with an empty destination field (placeholder is visible only when empty). */
const emptySendTo = () => [
  expectVisible(text(appString('SendBitcoinScreen.destinationScreenTitle'))),
  expectVisible(text(appString('SendBitcoinScreen.placeholder'))),
];

export default [
  step('I see {string}', shows),
  step('I see {string} and {string}', (first, second) => visible(first, second)),
  step('I see {string}, {string} and {string}', (first, second, third) =>
    visible(first, second, third),
  ),
  step('I see {string} with {string}', (first, second) => visible(first, second)),
  Then('{string} is shown', shows),
  Then('the text {string}', shows),
  Then('the toast {string} appears', toast),
  Then('a toast reads {string}', toast),
  Then('a toast reads text {string}', dynamicToast),
  Then('the alert {string} appears', shows),
  Then('the alert {string} opens', shows),
  Then('an alert reads {string}', shows),
  Then('a sheet reads {string}', shows),
  Then('the modal {string} opens', shows),
  Then('the {string} modal opens', shows),
  Then('a modal titled {string} opens', shows),
  Then('{string} opens', shows),
  Then('the {string} screen opens', shows),
  Then('the {string} step opens', shows),
  Then('the screen reads {string}', shows),
  Then('the button reads {string}', shows),
  Then('the header reads {string}', shows),
  Then('the title reads {string}', shows),
  Then('the row reads {string}', reads),
  Then('the row still reads {string}', reads),
  Then('the Mode row reads {string}', reads),
  Then('back on Settings the row reads {string}', reads),
  Then('the Account group starts with {string}', reads),
  Then('the error line reads {string}', shows),
  Then('Settings reads {string}', reads),
  Then('Settings still reads {string}', reads),
  Then('{string} reads {string}', (_element, value) => reads(value)),
  Then('the {string} row reads {string}', (row, value) => visible(row, value)),
  Then('{string} is disabled', (label) => [
    expectDisabled(
      label === 'Bitcoin' || label === 'Dollar' ? dynamicText('Toggle wallet') : text(label),
    ),
  ]),
  Then('the {string} button is disabled', (label) => [expectDisabled(text(label))]),
  Then('the button reads {string} and is disabled', (label) => [expectDisabled(text(label))]),
  Then('{string} is enabled', (label) => [expectEnabled(text(label))]),
  Then('the {string} button is enabled', (label) => [expectEnabled(text(label))]),
  Then('there is no {string} row', (label) => [expectNotVisible(text(label))]),
  Then('there is no {string} button', (label) => [expectNotVisible(text(label))]),
  Then('no {string} button is shown', (label) => [expectNotVisible(text(label))]),
  Then(
    'the {string} screen opens with the {string}, {string} and {string} switches',
    (screen, first, second, third) => [
      expectVisible(text(screen)),
      expectSwitch(text(first)),
      expectSwitch(text(second)),
      expectSwitch(text(third)),
    ],
  ),
  Then('the top row shows {string} and the bottom row shows {string}', (top, bottom) => [
    expectVisible(text(top)),
    expectBelow(text(bottom), text(top)),
  ]),
  Then('the top row shows text {string} and the bottom row shows text {string}', (top, bottom) => [
    expectVisible(dynamicText(top)),
    expectBelow(dynamicText(bottom), dynamicText(top)),
  ]),
  Then('the profile screen opens with an {string} button at the bottom', (label) => [
    expectVisible(text(appString('common.accounts'))),
    expectBelow(text(label), text(appString('common.accounts'))),
  ]),
  Then('{string} takes me back to the Send to screen with nothing entered', (label) => [
    tap(text(label)),
    ...emptySendTo(),
  ]),
  Then('the Send to screen opens with nothing entered', emptySendTo),
  Then('the app returns to Get Started', getStarted),
  Then('the app returns to the Get Started screen', getStarted),
  Then('the Get Started screen opens', getStarted),
  Then('the login method screen opens', () => [
    expectVisible(text(appString('LoginMethodScreen.title'))),
  ]),
  Then('the modal closes and nothing is shared', () => [
    expectNotVisible(text(appString('support.exportLogsTitle'))),
  ]),
];
