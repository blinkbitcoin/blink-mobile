// Getting around: every screen a story names is reached through the app map (app-map.json,
// generated from the app's source), never by taps spelled out here.
import {
  backend,
  expectVisible,
  Given,
  launch,
  type Selector,
  type StepContext,
  scroll,
  step,
  tap,
  text,
  textStartsWith,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';
import { composedText } from '../composed-text.mts';

/** Settings rows whose visible label is always followed by ": <value>". */
const COMPOSED_SETTINGS_ROWS = new Set([
  appString('common.yourAccount'),
  appString('DefaultWalletScreen.title'),
  appString('common.notifications'),
  appString('common.language'),
  appString('SettingsScreen.displayCurrency'),
  appString('SettingsScreen.theme'),
]);

/** Home has loaded once its two main actions are on screen. */
const homeLoaded = () => [
  expectVisible(text(appString('HomeScreen.send'))),
  expectVisible(text(appString('HomeScreen.receive'))),
];

const tapText = (label: string) => [tap(text(label))];

const reach = (screen: string, { navigateTo, namespace, require }: StepContext) => {
  if (namespace === 'non-custodial' && screen.toLowerCase() === 'transfer funds') {
    require(backend('spark-dollar-token'));
  }
  return navigateTo(screen);
};

/**
 * "Open" a screen the app map knows by that name: reach it; anything else (a tab, a button on
 * the screen the scenario is on) is tapped.
 */
const open = (label: string, context: StepContext) => reach(label, context) ?? tapText(label);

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

/**
 * Settings, then a row of it by its text; a row the app composes from its label and value
 * ("Mode: Enhanced") is checked for its value, then tapped by its label.
 */
const settingsRow = (label: string, { navigateTo }: StepContext) => {
  const settings = navigateTo('Settings');
  if (settings === null) return null;
  if (COMPOSED_SETTINGS_ROWS.has(label)) {
    const target = textStartsWith(`${label}: `);
    return [...settings, scroll(target), tap(target)];
  }
  const [head, ...value] = composedText(label);
  return [
    ...settings,
    scroll(head as Selector),
    ...value.map((selector) => expectVisible(selector)),
    tap(head as Selector),
  ];
};

export default [
  Given('I am on {string}', reach),
  step('I open the {string} screen', reach),
  ...NAMED.map((screen) => Given(`I am on ${screen}`, (context) => reach(screen, context))),
  ...OPENS.flatMap((opens) =>
    NAMED.map((screen) => step(`${opens} ${screen}`, (context) => reach(screen, context))),
  ),
  step('I open Settings and tap {string}', settingsRow),
  // Stable Balance only exists on a network with a Spark dollar token (USDB on mainnet, or
  // SPARK_REGTEST_TOKEN_IDENTIFIER on regtest). Require that capability so plain regtest
  // marks these stories blocked instead of failing on a missing Settings row.
  step('I tap "Stable Balance" in Settings', (context) => settingsRow('Stable Balance', context), {
    priority: 1,
    requires: [backend('spark-dollar-token')],
  }),
  step('I tap {string} in Settings', settingsRow),
  step('I open {string}', open),
  step('they open {string}', open),
  step('the user opens {string}', open),
  step('they open the {string} tab', open),
  step('the user opens the {string} tab', open),
  step('I open {string} and tap {string}', (first, second, context) => [
    ...open(first, context),
    tap(text(second)),
  ]),
  step('I open the app', () => [launch({ clearState: false, stopApp: true })]),
  step('Home loads', homeLoaded),
  step('Home opens', homeLoaded),
  step('Home is focused', homeLoaded),
  step('Home renders', homeLoaded),
];
