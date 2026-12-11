import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type Action,
  a11y,
  back,
  credentials,
  device,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectVisible,
  launch,
  runFixture,
  setDevSwitch,
  tap,
  text,
  type,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { i18nStringCatalog, stepTester } from '../../../tools/story-contract/src/testing/index.mts';
import en, { appString } from '../app-strings.mts';
import { openHome, openReceive, openScanner, openSend, openSettings } from '../routes.mts';
import assertions from './assertions.mts';
import deviceSteps from './device.mts';
import interaction from './interaction.mts';
import navigation from './navigation.mts';
import state from './state.mts';

/** Blink's whole library, its quoted text checked against the app's English strings. */
const steps = stepTester(
  [...assertions, ...deviceSteps, ...interaction, ...navigation, ...state],
  i18nStringCatalog(en),
);

const SEND = appString('HomeScreen.send');
const RECEIVE = appString('HomeScreen.receive');
const HOME_LOADED = [expectVisible(text(SEND)), expectVisible(text(RECEIVE))];
const SEEN = (label: string) => [expectVisible(text(label))];

/** Each step line, and the actions it resolves to. */
const CASES: readonly [string, readonly Action[]][] = [
  // interaction
  ['When I tap "Send"', [tap(text(SEND))]],
  ['When I press "Send"', [tap(text(SEND))]],
  ['When I choose "Send"', [tap(text(SEND))]],
  ['When they tap "Send"', [tap(text(SEND))]],
  ['When the user taps "Send"', [tap(text(SEND))]],
  ['When I tap "Send" and "Receive"', [tap(text(SEND)), tap(text(RECEIVE))]],
  ['When I type "maria"', [type('maria')]],
  ['When I enter "maria"', [type('maria')]],
  ['When I type "maria" and press "Send"', [type('maria'), tap(text(SEND))]],
  ['When I type "maria" and tap "Send"', [type('maria'), tap(text(SEND))]],
  ['When I press back', [back()]],
  // assertions
  ['Then I see "Send"', SEEN(SEND)],
  ['Then I see "Send" and "Receive"', [...SEEN(SEND), ...SEEN(RECEIVE)]],
  ['Then I see "Send", "Receive" and "Send"', [...SEEN(SEND), ...SEEN(RECEIVE), ...SEEN(SEND)]],
  ['Then I see "Send" with "Receive"', [...SEEN(SEND), ...SEEN(RECEIVE)]],
  ['Then "Send" is shown', SEEN(SEND)],
  ['Then the text "Send"', SEEN(SEND)],
  ['Then the toast "Send" appears', SEEN(SEND)],
  ['Then a toast reads "Send"', SEEN(SEND)],
  ['Then the alert "Send" appears', SEEN(SEND)],
  ['Then the alert "Send" opens', SEEN(SEND)],
  ['Then an alert reads "Send"', SEEN(SEND)],
  ['Then a sheet reads "Send"', SEEN(SEND)],
  ['Then the modal "Send" opens', SEEN(SEND)],
  ['Then the "Send" modal opens', SEEN(SEND)],
  ['Then a modal titled "Send" opens', SEEN(SEND)],
  ['Then "Send" opens', SEEN(SEND)],
  ['Then the "Send" screen opens', SEEN(SEND)],
  ['Then the "Send" step opens', SEEN(SEND)],
  ['Then the screen reads "Send"', SEEN(SEND)],
  ['Then the button reads "Send"', SEEN(SEND)],
  ['Then the header reads "Send"', SEEN(SEND)],
  ['Then the title reads "Send"', SEEN(SEND)],
  ['Then the row reads "Send"', SEEN(SEND)],
  ['Then the error line reads "Send"', SEEN(SEND)],
  ['Then Settings reads "Send"', SEEN(SEND)],
  ['Then "Balance" reads "Send"', SEEN(SEND)],
  ['Then the "Send" row reads "Receive"', [...SEEN(SEND), ...SEEN(RECEIVE)]],
  ['Then "Send" is disabled', [expectDisabled(text(SEND))]],
  ['Then the "Send" button is disabled', [expectDisabled(text(SEND))]],
  ['Then the button reads "Send" and is disabled', [expectDisabled(text(SEND))]],
  ['Then "Send" is enabled', [expectEnabled(text(SEND))]],
  ['Then the "Send" button is enabled', [expectEnabled(text(SEND))]],
  ['Then there is no "Send" row', [expectNotVisible(text(SEND))]],
  ['Then there is no "Send" button', [expectNotVisible(text(SEND))]],
  ['Then no "Send" button is shown', [expectNotVisible(text(SEND))]],
  // navigation
  ['Given I am on "Settings"', openSettings()],
  ['Given I am on Home', openHome()],
  ['When I open Home', openHome()],
  ['When I open Settings', openSettings()],
  ['When I open Send', openSend()],
  ['When I open Receive', openReceive()],
  ['When I open Settings and tap "Send"', [...openSettings(), tap(text(SEND))]],
  ['When I tap "Send" in Settings', [...openSettings(), tap(text(SEND))]],
  ['When I open "Send"', [tap(text(SEND))]],
  ['When they open "Send"', [tap(text(SEND))]],
  ['When the user opens "Send"', [tap(text(SEND))]],
  ['When they open the "Send" tab', [tap(text(SEND))]],
  ['When the user opens the "Send" tab', [tap(text(SEND))]],
  ['When I open "Send" and tap "Receive"', [tap(text(SEND)), tap(text(RECEIVE))]],
  ['When I open the app', [launch({ clearState: false })]],
  ['When Home loads', HOME_LOADED],
  ['When Home opens', HOME_LOADED],
  ['When Home is focused', HOME_LOADED],
  ['When Home renders', HOME_LOADED],
  // state
  ['Given I am logged in to a custodial account', [runFixture('account', { kind: 'custodial' })]],
  ['Given my account is custodial', [runFixture('account', { kind: 'custodial' })]],
  ['Given I am logged in on Home', [runFixture('account', { kind: 'custodial' }), ...openHome()]],
  [
    'Given I am logged in to a custodial account at Level 1',
    [runFixture('account', { kind: 'custodial', level: '1' })],
  ],
  ['Given my active account is non-custodial', [runFixture('account', { kind: 'non-custodial' })]],
  [
    'Given my active account is non-custodial in Incognito Mode',
    [runFixture('account', { kind: 'non-custodial', mode: 'incognito' })],
  ],
  ['Given the non-custodial feature flag is on', [setDevSwitch('non-custodial', true)]],
  ['Given the non-custodial feature flag is off', [setDevSwitch('non-custodial', false)]],
  // device
  ['Given the scanner is open', openScanner()],
];

describe("Blink's step library", () => {
  it('resolves every pattern to its actions, with no two definitions matching one step', async () => {
    for (const [line, actions] of CASES) assert.deepEqual(await steps.actions(line), actions, line);
  });

  it('marks what a step needs: a camera, Breez credentials', async () => {
    const needs = async (line: string) => {
      const resolution = await steps.resolve(line);
      return resolution.kind === 'resolved' ? resolution.requirements.map((item) => item.kind) : [];
    };
    assert.deepEqual(await needs('Given the scanner is open'), [device('camera')]);
    assert.deepEqual(await needs('Given my active account is non-custodial'), [
      credentials('breez'),
    ]);
    assert.deepEqual(await needs('When I open Settings'), []);
  });

  it('leaves a step pending when it names a screen with no route, a switch state or text the app lacks', async () => {
    for (const line of [
      'Given I am on "Card limits"',
      'Given the non-custodial feature flag is sideways',
      'Then I see "maria"',
    ])
      assert.equal((await steps.resolve(line)).kind, 'pending', line);
  });

  it('names Home and Settings by the accessibility labels the app gives them', async () => {
    assert.deepEqual((await steps.actions('When I open Settings')).slice(0, 2), [
      tap(a11y(appString('HomeScreen.title'))),
      tap(a11y(appString('SettingsScreen.title'))),
    ]);
  });
});
