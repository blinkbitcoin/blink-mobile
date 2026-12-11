// Getting around: every screen a story names is reached through the app map (app-map.json,
// generated from the app's source), never by taps spelled out here.
import {
  expectVisible,
  Given,
  launch,
  type StepContext,
  step,
  tap,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

/** Home has loaded once its two main actions are on screen. */
const homeLoaded = () => [
  expectVisible(text(appString('HomeScreen.send'))),
  expectVisible(text(appString('HomeScreen.receive'))),
];

const tapText = (label: string) => [tap(text(label))];

const reach = (screen: string, { navigateTo }: StepContext) => navigateTo(screen);

/** The screens stories name without quotes, as they name them; the map resolves each. */
const NAMED = [
  'Home',
  'Settings',
  'Send',
  'Receive',
  'the card dashboard',
  'the transaction history',
  'the account screen',
  'the profile screen',
  'the display currency screen',
  'the Get Started screen',
  'Full onboarding',
];

const OPENS = ['I open', 'they open', 'the user opens'];

/** Settings, then a row of it by its text. */
const settingsRow = (label: string, { navigateTo }: StepContext) => {
  const settings = navigateTo('Settings');
  return settings === null ? null : [...settings, tap(text(label))];
};

export default [
  Given('I am on {string}', reach),
  step('I open the {string} screen', reach),
  ...NAMED.map((screen) => Given(`I am on ${screen}`, (context) => reach(screen, context))),
  ...OPENS.flatMap((opens) =>
    NAMED.map((screen) => step(`${opens} ${screen}`, (context) => reach(screen, context))),
  ),
  step('I open Settings and tap {string}', settingsRow),
  step('I tap {string} in Settings', settingsRow),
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
