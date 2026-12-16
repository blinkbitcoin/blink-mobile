// Gestures, switches and the network: what a person does on a screen beyond tapping text.
// Switches are found by their accessibility label, which the app gives each one as its
// row's title, and checked by the on or off state it reports.
import {
  type Action,
  a11y,
  expectSwitch,
  expectVisible,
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

/** The PIN a story's steps set: any four digits do, as each test starts on a cleared app. */
const PIN = [...'1234'];
const enterPin = (): Action[] => PIN.map((digit) => tap(text(digit)));

/**
 * What a switch asks for after it is tapped, by its label and the state it is turned to:
 * turning the PIN on opens the keypad, to set the PIN and then verify it.
 */
const ASKS: Readonly<Record<string, Partial<Record<'on' | 'off', () => Action[]>>>> = {
  [appString('SecurityScreen.pinTitle')]: {
    on: () => [
      expectVisible(text(appString('PinScreen.setPin'))),
      ...enterPin(),
      expectVisible(text(appString('PinScreen.verifyPin'))),
      ...enterPin(),
    ],
  },
};

/** Turns the switch on or off, with what the app asks for on the way. */
const turn = (label: string, word: keyof typeof STATES): Action =>
  setSwitch(a11y(label), STATES[word], ASKS[label]?.[word]?.() ?? []);

const perState = (
  build: (word: keyof typeof STATES, on: boolean) => ReturnType<typeof step>[],
): ReturnType<typeof step>[] =>
  Object.entries(STATES).flatMap(([word, on]) => build(word as keyof typeof STATES, on));

export default [
  step('I slide to send', () => [
    expectVisible(text(appString('SendBitcoinConfirmationScreen.slideToSend'))),
    wait(500),
    swipe('right', SLIDER),
  ]),
  step('I pull the list down', () => [swipe('down')]),
  step('I expand the place sheet', () => [swipe('up', text(appString('MapScreen.navigate')))]),
  ...perState((word, on) => [
    step(`I switch {string} ${word}`, (label) => [turn(label, word)]),
    Then(`{string} is ${word}`, (label) => [expectSwitch(a11y(label), on)]),
    Then(`{string} stays ${word}`, (label) => [wait(STAYS_MS), expectSwitch(a11y(label), on)]),
    Given(`I am on {string} with {string} ${word}`, (screen, label, { navigateTo }) => {
      const path = navigateTo(screen);
      return path === null ? null : [...path, turn(label, word)];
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
