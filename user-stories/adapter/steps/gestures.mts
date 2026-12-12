// Gestures, switches and the network: what a person does on a screen beyond tapping text.
// Switches are found by their accessibility label, which the app gives each one as its
// row's title, and checked by the on or off state it reports.
import {
  a11y,
  expectSwitch,
  Given,
  setNetwork,
  setSwitch,
  step,
  swipe,
  Then,
  tap,
  text,
  wait,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

/** The send slider's handle, by its label. */
const SLIDER = a11y(appString('SendBitcoinConfirmationScreen.slideToSend'));

/** How long a switch is watched to stay as it is: the screen settles, then it is checked. */
const STAYS_MS = 5000;

const STATES = { on: true, off: false } as const;

const perState = (
  build: (word: keyof typeof STATES, on: boolean) => ReturnType<typeof step>[],
): ReturnType<typeof step>[] =>
  Object.entries(STATES).flatMap(([word, on]) => build(word as keyof typeof STATES, on));

export default [
  step('I slide to send', () => [swipe('right', SLIDER)]),
  step('I pull the list down', () => [swipe('down')]),
  ...perState((word, on) => [
    step(`I switch {string} ${word}`, (label) => [setSwitch(a11y(label), on)]),
    Then(`{string} is ${word}`, (label) => [expectSwitch(a11y(label), on)]),
    Then(`{string} stays ${word}`, (label) => [wait(STAYS_MS), expectSwitch(a11y(label), on)]),
    Given(`I am on {string} with {string} ${word}`, (screen, label, { navigateTo }) => {
      const path = navigateTo(screen);
      return path === null ? null : [...path, setSwitch(a11y(label), on)];
    }),
  ]),
  Given('no connection', () => [setNetwork(false)]),
  step('the connection drops', () => [setNetwork(false)]),
  step('the connection returns', () => [setNetwork(true)]),
  step('the connection returns and the user taps {string}', (label) => [
    setNetwork(true),
    tap(text(label)),
  ]),
];
