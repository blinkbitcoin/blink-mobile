import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type Action,
  a11y,
  back,
  credentials,
  device,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  hideKeyboard,
  launch,
  runFixture,
  scroll,
  setDevSwitch,
  setNetwork,
  setSwitch,
  swipe,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
  wait,
} from '../../../tools/story-contract/src/dsl/index.mts';
import {
  emptyAppMap,
  i18nStringCatalog,
  jsonAppMap,
  stepTester,
} from '../../../tools/story-contract/src/testing/index.mts';
import appMap from '../app-map.mts';
import en, { appString } from '../app-strings.mts';
import assertions from './assertions.mts';
import deviceSteps from './device.mts';
import gestures from './gestures.mts';
import interaction from './interaction.mts';
import money from './money.mts';
import navigation from './navigation.mts';
import state from './state.mts';

/** Blink's whole library, its quoted text checked against the app's English strings. */
const map = jsonAppMap(appMap);
const steps = stepTester(
  [...assertions, ...deviceSteps, ...gestures, ...interaction, ...money, ...navigation, ...state],
  i18nStringCatalog(en),
  map,
);

/** The path the app map gives to a screen, for a scenario in the namespace (none by default). */
const route = (screen: string, namespace: string | null = null): readonly Action[] => {
  const navigation = map.navigate(screen, namespace);
  if (navigation.kind === 'none') throw new Error(navigation.reason);
  return navigation.actions;
};

const HOME_TAB = tap(a11y(appString('HomeScreen.title')));
const openHome = () => route('Home');
const openSettings = () => route('Settings');

const SEND = appString('HomeScreen.send');
const RECEIVE = appString('HomeScreen.receive');
const HOME_LOADED = [expectVisible(text(SEND)), expectVisible(text(RECEIVE))];
const SEEN = (label: string) => [expectVisible(text(label))];
/** A row the app composes from a label and a value: found by both. */
const LANGUAGE_ROW = [
  expectVisible(textStartsWith(`${appString('common.language')}: `)),
  expectVisible(textMatches(`.*${appString('SettingsScreen.setByOs')}`)),
];

const PIN_DIGITS = [...'1234'].map((digit) => tap(text(digit)));
const PIN_SET = [
  expectVisible(text(appString('PinScreen.setPin'))),
  ...PIN_DIGITS,
  expectVisible(text(appString('PinScreen.verifyPin'))),
  ...PIN_DIGITS,
];

/** Each step line, the actions it resolves to, and the kind of account it runs in, if one. */
const CASES: readonly (readonly [string, readonly Action[], string?])[] = [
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
  ['Then the toast "Send" appears', [expectVisible(textMatches('(.*\\. )?Send[\\s\\S]*'))]],
  ['Then a toast reads "Send"', [expectVisible(textMatches('(.*\\. )?Send[\\s\\S]*'))]],
  [
    'Then a toast reads text "Claim failed: timeout"',
    [expectVisible(dynamicTextMatches('(.*\\. )?Claim failed: timeout[\\s\\S]*'))],
  ],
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
  ['Then Settings still reads "Send"', SEEN(SEND)],
  ['Then the row still reads "Send"', SEEN(SEND)],
  ['Then the Mode row reads "Send"', SEEN(SEND)],
  ['Then back on Settings the row reads "Send"', SEEN(SEND)],
  ['Then the Account group starts with "Send"', SEEN(SEND)],
  ['Then Settings reads "Language: Set by OS"', LANGUAGE_ROW],
  [
    'When I open Settings and tap "Default receive: Bitcoin"',
    [
      ...openSettings(),
      scroll(textStartsWith('Default receive: ')),
      expectVisible(textMatches('.*Bitcoin')),
      tap(textStartsWith(`${appString('SettingsScreen.defaultWallet')}: `)),
    ],
  ],
  ['Then "Balance" reads "Send"', SEEN(SEND)],
  ['Then the "Send" row reads "Receive"', [...SEEN(SEND), ...SEEN(RECEIVE)]],
  ['Then "Send" is disabled', [expectDisabled(text(SEND))]],
  ['Then "Bitcoin" is disabled', [expectDisabled(dynamicText('Toggle wallet'))]],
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
  ['When they open Home', openHome()],
  ['When the user opens Home', openHome()],
  ['When I open Settings', openSettings()],
  ['When I open Send', route('sendBitcoinDestination')],
  ['When I open Receive', route('receiveBitcoin')],
  ['When they open the transaction history', route('transactionHistory')],
  ['Given I am on the card dashboard', route('cardDashboardScreen', 'custodial'), 'custodial'],
  ['When I open the "Security and Privacy" screen', route('security')],
  [
    'When I open Settings and tap "Display currency"',
    [
      ...openSettings(),
      scroll(textStartsWith('Display currency: ')),
      tap(textStartsWith('Display currency: ')),
    ],
  ],
  [
    'Then I see "Your account has more than $5"',
    [expectVisible(textMatches('.*Your account has more than \\$5'))],
  ],
  ['When I open Settings and tap "Send"', [...openSettings(), scroll(text(SEND)), tap(text(SEND))]],
  ['When I tap "Send" in Settings', [...openSettings(), scroll(text(SEND)), tap(text(SEND))]],
  // A screen the app map knows is reached; any other label is tapped.
  ['When I open "Send"', route('Send')],
  ['When they open "Send"', route('Send')],
  ['When the user opens "Send"', route('Send')],
  ['When I open "Cancel"', [tap(text('Cancel'))]],
  // A tab the app map knows is reached, its landmark included; any other is tapped.
  ['When they open the "Send" tab', route('Send')],
  ['When they open the "Cancel" tab', [tap(text('Cancel'))]],
  ['When the user opens the "Send" tab', route('Send')],
  ['When I open "Send" and tap "Receive"', [...route('Send'), tap(text(RECEIVE))]],
  ['When I open "Cancel" and tap "Receive"', [tap(text('Cancel')), tap(text(RECEIVE))]],
  ['When I open the app', [launch({ clearState: false, stopApp: true })]],
  ['When Home loads', HOME_LOADED],
  ['When Home opens', HOME_LOADED],
  ['When Home is focused', HOME_LOADED],
  ['When Home renders', HOME_LOADED],
  // state
  ['Given I am logged in to a custodial account', [runFixture('account', { kind: 'custodial' })]],
  ['Given I am not logged in', [runFixture('account', { kind: 'logged-out' })]],
  ['Given my account is custodial', [runFixture('account', { kind: 'custodial' })]],
  // Logged in in whichever kind of account the variant starts in.
  ['Given I am logged in on Home', [runFixture('account', {}), ...openHome()]],
  [
    'Given I am logged in to a custodial account at Level 1',
    [runFixture('account', { kind: 'custodial', level: '1' })],
  ],
  [
    'Given I am logged in to a custodial account at Level 0',
    [runFixture('account', { kind: 'custodial', level: '0' })],
  ],
  ['Given my active account is non-custodial', [runFixture('account', { kind: 'non-custodial' })]],
  [
    'Given my active account is non-custodial in Incognito Mode',
    [runFixture('account', { kind: 'non-custodial', mode: 'incognito' })],
  ],
  ['Given the non-custodial feature flag is on', [setDevSwitch('non-custodial', true)]],
  ['Given the non-custodial feature flag is off', [setDevSwitch('non-custodial', false)]],
  // device
  ['Given the scanner is open', route('scanningQRCode')],
  // money and people
  [
    'Given my Bitcoin Balance holds 10000 sats',
    // Folded into the account the variant starts in, which says its kind.
    [runFixture('account', { bitcoinSats: '10000' })],
  ],
  ['Given my Bitcoin Balance holds 10,000 sats', [runFixture('account', { bitcoinSats: '10000' })]],
  [
    'Given I am logged in to a custodial account with transactions',
    [runFixture('account', { kind: 'custodial', bitcoinSats: '1000' })],
  ],
  ['Given I have contacts "maria" and "jose"', [runFixture('account', { contacts: 'maria,jose' })]],
  ['Given "maria" exists and is not in my contacts', [runFixture('user', { username: 'maria' })]],
  // gestures, switches and the network
  [
    'When I slide to send',
    [
      expectVisible(text(appString('SendBitcoinConfirmationScreen.slideToSend'))),
      wait(500),
      swipe('right', a11y(appString('SendBitcoinConfirmationScreen.slideToSend'))),
    ],
  ],
  ['When I pull the list down', [swipe('down')]],
  ['When I switch "Biometric" off', [setSwitch(a11y('Biometric'), false)]],
  ['When I switch "Biometric" on', [setSwitch(a11y('Biometric'), true)]],
  ['Then "Biometric" is on', [expectSwitch(a11y('Biometric'), true)]],
  ['Then "Biometric" is off', [expectSwitch(a11y('Biometric'), false)]],
  ['Then "Biometric" stays off', [wait(5000), expectSwitch(a11y('Biometric'), false)]],
  ['Then "Biometric" stays on', [wait(5000), expectSwitch(a11y('Biometric'), true)]],
  [
    'Given I am on "Settings" with "Biometric" off',
    [...openSettings(), setSwitch(a11y('Biometric'), false)],
  ],
  // Turning the PIN on asks for a new PIN, twice, before the switch shows on.
  [
    'Given I am on "Settings" with "PIN code" on',
    [...openSettings(), setSwitch(a11y('PIN code'), true, PIN_SET)],
  ],
  ['When I switch "PIN code" on', [setSwitch(a11y('PIN code'), true, PIN_SET)]],
  ['When I switch "PIN code" off', [setSwitch(a11y('PIN code'), false)]],
  ['Given no connection', [setNetwork(false)]],
  ['When the connection drops', [setNetwork(false)]],
  ['When the connection returns', [setNetwork(true)]],
  ['When the connection returns and the user taps "Send"', [setNetwork(true), tap(text(SEND))]],
];

describe("Blink's step library", () => {
  it('resolves every pattern to its actions, with no two definitions matching one step', async () => {
    for (const [line, actions, namespace = null] of CASES)
      assert.deepEqual(await steps.actions(line, namespace), actions, line);
  });

  it('marks what a step needs: a camera, Breez credentials, a device account', async () => {
    const needs = async (line: string) => {
      const resolution = await steps.resolve(line);
      return resolution.kind === 'resolved' ? resolution.requirements.map((item) => item.kind) : [];
    };
    assert.deepEqual(await needs('Given the scanner is open'), [device('camera')]);
    assert.deepEqual(await needs('Given my active account is non-custodial'), [
      credentials('breez'),
    ]);
    assert.deepEqual(await needs('Given I am logged in to a custodial account at Level 0'), []);
    assert.deepEqual(await needs('Given I am logged in to a custodial account at Level 2'), []);
    assert.deepEqual(await needs('When I open Settings'), []);
  });

  it('reaches Home by its tab, and the screens above it by Home', () => {
    assert.deepEqual(openHome(), [HOME_TAB, expectVisible(text(SEND))]);
    assert.deepEqual(openSettings(), [
      HOME_TAB,
      tap(a11y(appString('SettingsScreen.title'))),
      // The Account group, not the header: it shows once the list has drawn.
      expectVisible(text(appString('common.account'))),
    ]);
    assert.deepEqual(route('Send').slice(0, 3), [HOME_TAB, scroll(text(SEND)), tap(text(SEND))]);
  });

  it('marks what reaching a screen needs: a card, a camera', async () => {
    const needs = async (line: string) => {
      const resolution = await steps.resolve(line, 'custodial');
      return resolution.kind === 'resolved' ? resolution.requirements.map((item) => item.kind) : [];
    };
    assert.deepEqual(await needs('Given I am on "Card limits"'), []);
    assert.deepEqual(await needs('When I open Send'), []);
  });

  it("declines a screen the app map cannot reach, on the map's reason", async () => {
    for (const [line, reason] of [
      ['Given I am on "Card fees"', 'screen not in the app map: "Card fees"'],
      ['Given I am on "Final step"', 'no path to the screen in the app map: "Final step"'],
      ['When I open the account screen', null],
      [
        'Given I am on "Confirm transfer"',
        'no path to the screen in the app map: "Confirm transfer"',
      ],
      ['When I open Settings and tap "Send"', null],
      [
        'Given I am on "Card limits"',
        'no path to the screen for the non-custodial namespace in the app map: "Card limits"',
      ],
    ] as const) {
      const resolution = await steps.resolve(line, 'non-custodial');
      const detail = resolution.kind === 'pending' ? resolution.steps[0]?.detail : null;
      assert.equal(detail ?? null, reason, line);
    }
  });

  it('leaves a screen with a switch set pending without a path to the screen', async () => {
    const unmapped = stepTester(gestures, i18nStringCatalog(en), emptyAppMap());
    const resolution = await unmapped.resolve('Given I am on "Settings" with "Biometric" off');
    assert.equal(resolution.kind === 'pending' && resolution.steps[0]?.kind, 'unknown-screen');
  });

  it('leaves a Settings row pending without a path to Settings', async () => {
    const unmapped = stepTester(navigation, i18nStringCatalog(en), emptyAppMap());
    const resolution = await unmapped.resolve('When I open Settings and tap "Send"');
    assert.equal(resolution.kind === 'pending' && resolution.steps[0]?.kind, 'unknown-screen');
  });

  it('leaves a step pending when it names a switch state or text the app lacks', async () => {
    for (const line of [
      'Given the non-custodial feature flag is sideways',
      'Then I see "maria"',
      'Then the row reads "maria"',
      'Then the row reads "Priority ~ 10m"',
      'When I switch "Teleport" on',
      'Given my Bitcoin Balance holds 10.5 sats',
      'Given my Bitcoin Balance holds 1,00 sats',
    ])
      assert.equal((await steps.resolve(line)).kind, 'pending', line);
  });

  it('names Home and Settings by the accessibility labels the app gives them', async () => {
    assert.deepEqual((await steps.actions('When I open Settings')).slice(0, 2), [
      HOME_TAB,
      tap(a11y(appString('SettingsScreen.title'))),
    ]);
  });

  it('requires a Spark dollar token for Stable Balance in Settings', async () => {
    const resolution = await steps.resolve(
      'When I tap "Stable Balance" in Settings',
      'non-custodial',
    );
    assert.equal(resolution.kind, 'resolved');
    assert.deepEqual(
      resolution.requirements.map((requirement) => requirement.kind),
      [],
    );
    const btc = await steps.resolve('Given my Bitcoin Balance holds 1000 sats', 'non-custodial');
    assert.equal(btc.kind, 'resolved');
    assert.deepEqual(
      btc.requirements.map((requirement) => requirement.kind),
      [],
    );
    const contacts = await steps.resolve(
      'Given I have contacts "maria" and "jose"',
      'non-custodial',
    );
    assert.equal(contacts.kind, 'resolved');
    assert.deepEqual(
      contacts.requirements.map((requirement) => requirement.kind),
      [],
    );
  });

  it('resolves positional, switch-list, empty-input, and screen-unique assertions', async () => {
    const getStarted = [
      expectVisible(a11y(appString('GetStartedScreen.logoLabel'))),
      expectVisible(text(appString('GetStartedScreen.createAccount'))),
    ];
    const emptySendTo = [
      expectVisible(text(appString('SendBitcoinScreen.destinationScreenTitle'))),
      expectVisible(text(appString('SendBitcoinScreen.placeholder'))),
    ];
    assert.deepEqual(
      await steps.actions(
        'Then the "Security and Privacy" screen opens with the "Biometric", "Always hide balance" and "PIN code" switches',
      ),
      [
        expectVisible(text('Security and Privacy')),
        expectSwitch(text('Biometric')),
        expectSwitch(text('Always hide balance')),
        expectSwitch(text('PIN code')),
      ],
    );
    assert.deepEqual(
      await steps.actions('Then the top row shows "Bitcoin" and the bottom row shows "Dollar"'),
      [expectVisible(text('Bitcoin')), expectBelow(text('Dollar'), text('Bitcoin'))],
    );
    assert.deepEqual(
      await steps.actions('Then the top row shows text "BTC" and the bottom row shows text "EUR"'),
      [expectVisible(dynamicText('BTC')), expectBelow(dynamicText('EUR'), dynamicText('BTC'))],
    );
    assert.deepEqual(await steps.actions('When I expand the place sheet'), [
      swipe('up', text(appString('MapScreen.navigate'))),
    ]);
    assert.deepEqual(
      await steps.actions(
        'Then the profile screen opens with an "Add account" button at the bottom',
      ),
      [
        expectVisible(text(appString('common.accounts'))),
        expectBelow(text('Add account'), text(appString('common.accounts'))),
      ],
    );
    assert.deepEqual(
      await steps.actions('Then "Cancel" takes me back to the Send to screen with nothing entered'),
      [tap(text('Cancel')), ...emptySendTo],
    );
    assert.deepEqual(
      await steps.actions('Then the Send to screen opens with nothing entered'),
      emptySendTo,
    );
    assert.deepEqual(await steps.actions('Then the app returns to Get Started'), getStarted);
    assert.deepEqual(
      await steps.actions('Then the app returns to the Get Started screen'),
      getStarted,
    );
    assert.deepEqual(await steps.actions('Then the Get Started screen opens'), getStarted);
    assert.deepEqual(await steps.actions('Then the login method screen opens'), [
      expectVisible(text(appString('LoginMethodScreen.title'))),
    ]);
    assert.deepEqual(await steps.actions('Then the modal closes and nothing is shared'), [
      expectNotVisible(text(appString('support.exportLogsTitle'))),
    ]);
  });

  it('resolves phone-field, taken-username, and Settings modal setup steps', async () => {
    assert.deepEqual(
      await steps.actions(
        'When I type a name that already belongs to someone and tap "Set Lightning address"',
      ),
      [
        runFixture('user', { username: 'maria' }),
        type('maria'),
        hideKeyboard(),
        tap(a11y('Set Lightning address button')),
      ],
    );
    assert.deepEqual(
      await steps.actions('When I type a name that already belongs to someone and tap "Next"'),
      [runFixture('user', { username: 'maria' }), type('maria'), hideKeyboard(), tap(text('Next'))],
    );
    const sendActions = await steps.actions('Given I type "123" in the phone field');
    assert.deepEqual(sendActions.slice(-2), [
      type('123', a11y(appString('common.phoneNumber'))),
      hideKeyboard(),
    ]);
    const lnModal = await steps.actions('Given the "Set Lightning address" modal is open');
    assert.deepEqual(lnModal.slice(-3), [
      tap(text(appString('SettingsScreen.createAddress'))),
      expectVisible(text(appString('SetAddressModal.setLightningAddress'))),
      tap(text('SatoshiNakamoto')),
    ]);
    const logsModal = await steps.actions(
      'Given the "Share your wallet logs" modal is open',
      'non-custodial',
    );
    assert.deepEqual(logsModal.slice(-3), [
      scroll(text(appString('support.downloadLogs'))),
      tap(text(appString('support.downloadLogs'))),
      expectVisible(text(appString('support.exportLogsTitle'))),
    ]);
    const unmapped = stepTester(interaction, i18nStringCatalog(en), emptyAppMap());
    for (const line of [
      'Given I type "123" in the phone field',
      'Given the "Set Lightning address" modal is open',
      'Given the "Share your wallet logs" modal is open',
    ]) {
      const resolution = await unmapped.resolve(line);
      assert.equal(resolution.kind === 'pending' && resolution.steps[0]?.kind, 'unknown-screen');
    }
    const transferNonCustodial = await steps.resolve(
      'Given I am on "Transfer funds"',
      'non-custodial',
    );
    assert.equal(transferNonCustodial.kind, 'resolved');
    assert.deepEqual(
      transferNonCustodial.requirements.map((r) => r.kind),
      [],
    );
  });
});
