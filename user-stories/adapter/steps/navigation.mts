// Getting around: Home's tab and buttons, Settings, and the screens a story names by title.
import {
  expectVisible,
  Given,
  launch,
  step,
  tap,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';
import { openHome, openReceive, openSend, openSettings, routeTo } from '../routes.mts';

/** Home has loaded once its two main actions are on screen. */
const homeLoaded = () => [
  expectVisible(text(appString('HomeScreen.send'))),
  expectVisible(text(appString('HomeScreen.receive'))),
];

const tapText = (label: string) => [tap(text(label))];

export default [
  Given('I am on {string}', (screen) => routeTo(screen)),
  Given('I am on Home', openHome),
  step('I open Home', openHome),
  step('I open Settings', openSettings),
  step('I open Send', openSend),
  step('I open Receive', openReceive),
  step('I open Settings and tap {string}', (label) => [...openSettings(), tap(text(label))]),
  step('I tap {string} in Settings', (label) => [...openSettings(), tap(text(label))]),
  step('I open {string}', tapText),
  step('they open {string}', tapText),
  step('the user opens {string}', tapText),
  step('they open the {string} tab', tapText),
  step('the user opens the {string} tab', tapText),
  step('I open {string} and tap {string}', (first, second) => [
    tap(text(first)),
    tap(text(second)),
  ]),
  step('I open the app', () => [launch({ clearState: false })]),
  step('Home loads', homeLoaded),
  step('Home opens', homeLoaded),
  step('Home is focused', homeLoaded),
  step('Home renders', homeLoaded),
];
