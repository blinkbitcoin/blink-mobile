// Canonical deterministic step matchers (see .agents/skills/blink-story-contract/SKILL.md).
// Every expression here maps 1:1 to Maestro actions or an explicit capability requirement.
import {
  a11y,
  backend,
  background,
  credentials,
  device,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  fixture,
  Given,
  hideKeyboard,
  launch,
  openLink,
  platform,
  runFixture,
  scroll,
  setNetwork,
  step,
  swipe,
  Then,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
  When,
  wait,
} from '@blinkbitcoin/story-contract/dsl';
import { appString } from '../app-strings.mts';
import { buttonName, nameOf } from './internal/buttons.mts';

const absent = (label: string) => [expectNotVisible(text(label))];
const textContaining = (value: string) =>
  dynamicTextMatches(`[\\s\\S]*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*`);
/** Custodial stories run on the Local backend (`10.0.2.2:3000`); non-custodial stories use `blink.sv`. */
const localDynamicText = (value: string, namespace: string | null) => {
  if (namespace === 'custodial') {
    let localized = value;
    if (localized.includes('@blink.sv') && localized !== 'feedback@blink.sv') {
      localized = localized.replaceAll('@blink.sv', '@10.0.2.2:3000');
    }
    if (localized.includes('@10.0.2.2:3000')) {
      localized = localized
        .replaceAll('a Blink address', 'a Local address')
        .replaceAll("Blink's servers", "Local's servers");
    }
    return dynamicText(localized);
  }
  if (namespace === 'non-custodial' && value.includes('@10.0.2.2:3000')) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return dynamicTextMatches(
      escaped.replaceAll(
        '@10\\.0\\.2\\.2:3000',
        '@(blink\\.sv|pay\\.staging\\.blink\\.sv|staging\\.blink\\.sv|10\\.0\\.2\\.2:3000)',
      ),
    );
  }
  return dynamicText(value);
};
/** The email field, named by its placeholder, which is its label too. */
const EMAIL_FIELD = appString('EmailRegistrationInitiateScreen.placeholder');
const DIRECTIONS = new Set(['up', 'down', 'left', 'right'] as const);
type Direction = 'up' | 'down' | 'left' | 'right';
const FIRST_SECTION_LESSONS = [
  ['So what exactly is Bitcoin?', 'Digital money'],
  ['I just earned a “Sat". What is that?', 'The smallest unit of Bitcoin'],
  ['Where do the bitcoins exist?', 'On the Internet'],
  ['Who controls Bitcoin?', 'A voluntary community of users around the world'],
  [
    'If Bitcoin is digital money, can’t someone just copy it — and create free money?',
    'No — it is impossible to copy or duplicate the value of bitcoin',
  ],
] as const;
const learnAction = (namespace: string | null) =>
  namespace === 'non-custodial' ? text('Continue') : textStartsWith('Earn ');

export default [
  // Composable account & user preconditions
  Given('my username is {string}', (username) => [runFixture('account', { username })]),
  Given('the username {string} is available', (freeUsername) => [
    runFixture('account', { freeUsername }),
  ]),
  Given('my Dollar Balance holds ${int}', (dollars, { namespace }) => [
    runFixture('account', {
      kind: namespace === 'non-custodial' ? 'non-custodial' : 'custodial',
      usdCents: String(Number(dollars) * 100),
    }),
  ]),
  Given('I have contacts {string}', (contacts, { namespace }) => {
    if (namespace === 'non-custodial') {
      return [runFixture('account', { kind: 'non-custodial', contacts })];
    }
    return [runFixture('account', { contacts })];
  }),
  Given('the user {string} exists', (username) => [runFixture('user', { username })]),

  // Canonical actions
  step('I tap text {string}', (value, { namespace }) => [tap(localDynamicText(value, namespace))]),
  step('I tap text containing {string}', (value) => [tap(textContaining(value))]),
  When('I tap the {string} icon', (label) => [tap(a11y(nameOf(label)))]),
  When('I tap the remove profile icon', ({ namespace }) => [
    tap(a11y(namespace === 'non-custodial' ? 'Remove account' : 'Close')),
  ]),
  When('I tap the {string} input', (label) => [tap(a11y(label))]),
  When('I tap the {string} button', (label) => [hideKeyboard(), tap(a11y(buttonName(label)))]),
  When('I tap the {string} action button', (label) => [tap(a11y(buttonName(label)))]),
  When('I scroll to {string}', (label) => [scroll(text(label))]),
  When('I scroll to text {string}', (value, { namespace }) => [
    scroll(localDynamicText(value, namespace)),
  ]),
  When('I scroll up to {string}', (label) => [scroll(text(label), 'up')]),
  When('I scroll to and tap {string}', (label) => [scroll(text(label)), tap(text(label))]),
  When('I expand {string}', (label) => [scroll(text(label)), tap(text(label))]),
  When('I start the first lesson', ({ namespace }) => [tap(learnAction(namespace))]),
  When('I open the quiz question', ({ namespace }) => [tap(learnAction(namespace))]),
  When('I complete the first Learn section', ({ namespace }) => {
    const button = learnAction(namespace);
    return [
      ...(namespace === 'custodial' ? [runFixture('account', { quizRewards: 'true' })] : []),
      ...FIRST_SECTION_LESSONS.flatMap(([title, answer], index) => [
        tap(button),
        expectVisible(text(title)),
        tap(button),
        tap(text(answer)),
        tap(text('Keep digging!')),
        ...(index < FIRST_SECTION_LESSONS.length - 1 ? [wait(500), swipe('left')] : []),
      ]),
    ];
  }),
  When('I swipe {word}', (direction) =>
    DIRECTIONS.has(direction as Direction) ? [swipe(direction as Direction)] : null,
  ),
  When('I swipe {word} on {string}', (direction, label) =>
    DIRECTIONS.has(direction as Direction) ? [swipe(direction as Direction, text(label))] : null,
  ),
  When('I swipe the QR code {word}', (direction) =>
    DIRECTIONS.has(direction as Direction)
      ? [swipe(direction as Direction, a11y(appString('Accessibility.qrCode')))]
      : null,
  ),
  When('I tap the unclaimed deposits banner', () => [
    scroll(textStartsWith('You have ')),
    tap(textStartsWith('You have ')),
  ]),
  When('I tap the phone Lightning address', () => [tap(textStartsWith('+'))]),
  When('I tap the Expiration Time selector', () => [
    scroll(textStartsWith('Expiration Time')),
    tap(textStartsWith('Expiration Time')),
  ]),
  When('I enter {string} on the keypad', (digits) =>
    [...digits].map((d) => tap(d === '.' ? dynamicText(d) : text(d))),
  ),
  When('I clear {int} digits on the keypad', (count) =>
    Array.from({ length: Number(count) }, () => tap(a11y('Delete'))),
  ),
  When('I enter {string} sats on the keypad', (digits) => [
    tap(dynamicText('$0.00')),
    ...[...digits].map((d) => tap(text(d))),
  ]),
  When('I pull to refresh', () => [swipe('down')]),
  When('I slide to transfer', () => [
    expectVisible(textMatches('Transfer .+ to .+')),
    wait(1500),
    swipe('right', textMatches('Transfer .+ to .+')),
  ]),
  When('I slide the amount slider to the end', () => [
    swipe('right', a11y('Slide to select amount')),
  ]),
  When('I tap the middle of the amount slider', () => [tap(a11y('Slide to select amount'))]),
  When('I confirm the recipient address', () => [
    tap(textMatches('.*is the right address\\.')),
    tap(text("I'm 100% sure")),
  ]),
  When('I tap the pending deposit pill', () => [tap(textMatches('.*pending'))]),
  When('I accept the card subscription terms', () => [
    tap(textStartsWith('I understand Blink Orange is free for now')),
    tap(textStartsWith('I have reviewed and agree to the')),
    tap(text('Accept')),
  ]),
  When('I accept the card acknowledgement terms', () => [
    tap(dynamicText('I accept the E-Sign Consent')),
    tap(dynamicText('I accept the Issuer’s Privacy Policy, and Blink Card Terms')),
    tap(textStartsWith('I certify that the information I have provided is accurate')),
    tap(textStartsWith('I acknowledge that applying for the Blink Card')),
    tap(text('Accept')),
  ]),
  When('I choose Enhanced Mode', () => [tap(textMatches('Enhanced\\s+Mode'))]),
  When('I choose Incognito Mode', () => [tap(textMatches('Incognito\\s+Mode'))]),
  When('I select country {string}', (country) => [
    tap(textStartsWith('+')),
    wait(500),
    type((country.split(' ')[0] as string).toLowerCase()),
    tap(dynamicText(country)),
    wait(500),
  ]),
  When('I type {string} into {string}', (value, field, { namespace }) => {
    // On Android, hideKeyboard presses Back, which closes full-screen Search modals (onRequestClose).
    if (field === 'Search') return [type(value, text(field))];
    // Unclaimed deposit refund input uses regtest placeholder "bcrt1q..." below its label.
    if (field === 'Bitcoin address for refund') {
      return [type(value, dynamicText('bcrt1q...')), hideKeyboard()];
    }
    // The field an account adds its email address in, named by its placeholder. Blink lets one
    // account hold an address and the local backend keeps its accounts between runs, so the
    // address is taken from whoever holds it before the flow starts, as a username is
    // (fixtures/account.mts, freeEmail). Logging in with an address takes it from nobody.
    if (field === EMAIL_FIELD && namespace === 'custodial') {
      return [
        runFixture('account', { freeEmail: value }),
        type(value, text(field)),
        hideKeyboard(),
      ];
    }
    // Phone/email validation code inputs carry accessibilityLabel "6 Digit Code" and auto-submit on 6 digits.
    if (field === '6 Digit Code') return [type(value, text(field))];
    // Card limit and splash minimum fields share label text with a sibling <Text>, so target by a11y label.
    // The daily one's label is its own: "Daily spending" is also the title of the current limit.
    if (field === 'Daily spending') return [type(value, a11y('Daily limit'))];
    if (field === 'Password') return [type(value, a11y('Encryption password')), hideKeyboard()];
    if (
      field === 'Monthly spending limits' ||
      field === 'Daily ATM limits' ||
      field === 'Minimum amount (SAT)'
    ) {
      return [type(value, a11y(field))];
    }
    // Conversion screen amount inputs use an in-app numpad (not a native TextInput).
    const tapNumpad = (digits: string) =>
      [...digits].map((ch) => tap(ch === '.' ? dynamicText('.') : text(ch)));
    if (field === 'Bitcoin') return [tap(dynamicText('0 SAT')), ...tapNumpad(value)];
    if (field === 'Dollar') return [tap(dynamicText('$0')), ...tapNumpad(value)];
    // On Local, PhoneLoginInput already prefills "66667777"; only select El Salvador (+503) so
    // the 8-digit fixture number validates under US (+1) / EU defaults without doubling it.
    if (field === 'Phone Number' && value === '66667777') {
      return [
        tap(textStartsWith('+')),
        wait(500),
        type('salv'),
        tap(dynamicText('El Salvador (+503)')),
        wait(500),
        hideKeyboard(),
      ];
    }
    return [type(value, text(field)), hideKeyboard()];
  }),
  When('I type {string} into {string} keeping focus', (value, field) => [type(value, text(field))]),
  When('I background and return to the app', () => [
    background(),
    launch({ clearState: false, stopApp: false }),
  ]),
  When('I leave the app for {int} seconds and return', (seconds) => [
    background(),
    wait(Number(seconds) * 1000),
    launch({ clearState: false, stopApp: false }),
  ]),
  When('I go offline', () => [setNetwork(false)]),
  When('I go back online', () => [setNetwork(true)]),
  When('I wait {int} seconds', (seconds) => [wait(Number(seconds) * 1000)]),
  When('I hide the keyboard', () => [hideKeyboard()]),
  When('I open the deep link {string}', (url) => [openLink(url)]),

  // Canonical assertions
  Then('I see text {string}', (value, { namespace }) => [
    expectVisible(localDynamicText(value, namespace)),
  ]),
  Then('I see contact handle {string}', (name, { namespace }) => [
    expectVisible(
      dynamicText(namespace === 'non-custodial' ? `${name}@blink.sv` : `${name}@10.0.2.2:3000`),
    ),
  ]),
  Then('I see text starting with {string}', (prefix) => [expectVisible(textStartsWith(prefix))]),
  Then('I see text containing {string}', (value) => [expectVisible(textContaining(value))]),
  Then('the slider shows payment progress', () => [
    expectVisible(
      textMatches(
        '(Reviewing|Signing|Finding route|Broadcasting|Checking delivery|Almost there|Any time now|Hang tight|Still on its way).*',
      ),
    ),
  ]),
  Then('I see a truncated invoice', () => [expectVisible(textMatches('.*\\.\\.\\..*'))]),
  Then('I see the {string} icon', (label) => [expectVisible(a11y(label))]),
  Then('the PIN keypad is shown', () => [
    expectVisible(text('1')),
    expectVisible(text('9')),
    expectVisible(text('0')),
  ]),
  Then('I do not see {string}', absent),
  Then('I do not see text {string}', (value) => [expectNotVisible(dynamicText(value))]),
  Then('there is no {string}', absent),
  Then('there is no {string} card', absent),
  Then('there is no {string} section', absent),
  Then('there is no {string} banner', absent),
  Then('{string} is below {string}', (lower, upper) => [expectBelow(text(lower), text(upper))]),
  Then('{string} is switched on', (label) => [expectSwitch(text(label), true)]),
  Then('{string} is switched off', (label) => [expectSwitch(text(label), false)]),
  Then('{string} is a switch', (label) => [expectSwitch(text(label))]),
  Then('I see the lesson marked completed', ({ namespace }) => [
    ...(namespace === 'custodial' ? [runFixture('account', { quizRewards: 'true' })] : []),
    expectVisible(namespace === 'non-custodial' ? text('Correct') : dynamicText('1 sat earned')),
  ]),

  // Explicit capability requirements for stories that cannot run on local backend + emulator
  Given('a Blink Card backend is available', () => [], {
    fixtures: [fixture('dev-switch', { name: 'dev-scenario', on: 'card:active' })],
  }),
  Given('a trial Level 0 device account', () => [], {
    fixtures: [fixture('account', { kind: 'custodial', level: '0' })],
  }),
  Given('I just upgraded a trial account to Level 1', () => [], {
    fixtures: [fixture('account', { kind: 'custodial', level: '0', upgradeToLevel1: 'true' })],
  }),
  Given('I just upgraded a trial account to Level 1 with email verification active', () => [], {
    fixtures: [
      fixture('account', {
        kind: 'custodial',
        level: '0',
        upgradeToLevel1: 'true',
        devScenario: 'onboarding:email-verify-ok',
      }),
    ],
  }),
  Given('a Spark dollar token is configured', () => [], {
    fixtures: [fixture('account', { kind: 'non-custodial', sparkDollar: 'true' })],
  }),
  Given('a funded non-custodial wallet on regtest', () => [], {
    requires: [credentials('breez')],
    fixtures: [fixture('account', { kind: 'non-custodial', bitcoinSats: '10000' })],
  }),
  Given('a standalone bundled build is running', () => [], { requires: [backend('bundled-js')] }),
  // A scenario about what one phone alone does; the other phone has a scenario of its own.
  Given('I am on Android', () => [], { requires: [platform('android')] }),
  Given('I am on an iPhone', () => [], { requires: [platform('ios')] }),
  // The app's own flag for it (iosPasswordManagerEnabled): Android offers it without one.
  Given('the password manager is enabled on iOS', () => [], {
    fixtures: [fixture('dev-switch', { name: 'ios-password-manager', on: 'true' })],
  }),
  Given('the password manager is not enabled on iOS', () => [], {
    fixtures: [fixture('dev-switch', { name: 'ios-password-manager', on: 'false' })],
  }),
  // An iPhone's share sheet, by its close button: what else it reads is the system's.
  Then('the share sheet opens', () => [expectVisible(text('Close'))]),
  When('I close the share sheet', () => [tap(text('Close'))]),
  // Broken on the network, where an outage is: no request connects and the live connection
  // drops (the network-fault fixture), with no switch in the app.
  Given('Blink is down', () => [], {
    fixtures: [fixture('network-fault', { name: 'backend-down', on: 'true' })],
  }),
  // On before the login: what the app has loaded once it keeps, and Home loads the list too.
  Given('the list of currencies cannot be loaded', () => [], {
    fixtures: [fixture('account', { faults: 'currency-list' })],
  }),
  // A custodial account asks Blink for a new address, which the network holds; a
  // non-custodial wallet asks its own library, where only the app's scenario reaches.
  Given('creating a receive address stays pending', () => [
    runFixture('network-fault', { name: 'receive-address-create', on: 'true' }),
    runFixture('dev-switch', { name: 'dev-scenario', on: 'receive:address-create-pending' }),
  ]),
  // Two-factor is on for real (the account fixture), so no code the story types is the
  // authenticator's, and Blink itself says it is wrong.
  Given('the two-factor code entered to disable 2FA is wrong', () => [], {
    fixtures: [fixture('account', { twoFactor: 'true' })],
  }),
  // Blink takes two-factor off only below a balance; that refusal is its answer on the
  // network, to an account that really has two-factor on.
  Given('the server refuses removing two-factor authentication for the balance', () => [], {
    fixtures: [fixture('account', { twoFactor: 'true', faults: 'two-factor-removal-refused' })],
  }),
  Given('the address server is down', () => [], {
    fixtures: [fixture('dev-switch', { name: 'lnurl-outage', on: 'true' })],
  }),
  Given('custodial sends drop the answer', () => [
    runFixture('dev-switch', { name: 'send-fault', on: 'drop' }),
  ]),
  Given('custodial sends fail before sending', () => [
    runFixture('dev-switch', { name: 'send-fault', on: 'fail' }),
  ]),
  Given('custodial send history lookups fail', () => [
    runFixture('dev-switch', { name: 'send-fault', on: 'history' }),
  ]),
  Given('network fault injection is active', () => [], { requires: [backend('fault-injection')] }),
  Given('a restricted region gate is active', () => [], {
    fixtures: [fixture('dev-switch', { name: 'region-gate', on: 'true' })],
  }),
  Given('an unrestricted region is active', () => [], {
    fixtures: [fixture('dev-switch', { name: 'region-gate', on: 'false' })],
  }),
  Given('non-custodial accounts are enabled', () => [
    runFixture('dev-switch', { name: 'non-custodial', on: 'true' }),
  ]),
  Given('a sanctioned region is active', () => [], {
    fixtures: [fixture('dev-switch', { name: 'sanctioned-region', on: 'true' })],
  }),
  Given('live BTCMap submission is available', () => [], {
    fixtures: [fixture('dev-switch', { name: 'btcmap-fixture', on: 'true' })],
  }),
  Given('live BTCMap submission is available near El Zonte', () => [], {
    fixtures: [fixture('dev-switch', { name: 'btcmap-fixture', on: 'nearby' })],
  }),
  Given('a physical device with NFC is attached', () => [], { requires: [device('nfc')] }),
  Given('a physical device with biometrics is attached', () => [], {
    requires: [device('biometrics')],
  }),
  Given('a physical device with a camera is attached', () => [], { requires: [device('camera')] }),
  Given('a second custodial profile is saved', () => [], {
    fixtures: [fixture('account', { extraCustodial: 'true' })],
  }),
  Given('I have completed every Learn section', ({ namespace, require }) => {
    if (namespace === 'non-custodial') {
      require(backend('quiz-progress'));
      return [runFixture('account', { kind: 'non-custodial' })];
    }
    return [runFixture('account', { allQuizzes: 'true' })];
  }),
  Given('a logged-out tab session is open', () => [], {
    fixtures: [fixture('account', { kind: 'logged-out', loggedOutTabs: 'true' })],
  }),
  Given('my Inner Circle has welcomed people', () => [], {
    fixtures: [fixture('dev-switch', { name: 'circles-fixture', on: 'active' })],
  }),
  Given('my Inner Circle has welcomed people in a quiet month', () => [], {
    fixtures: [fixture('dev-switch', { name: 'circles-fixture', on: 'quiet' })],
  }),
  Given('quiz rewards are enabled on the backend', () => [], {
    fixtures: [fixture('account', { quizRewards: 'true' })],
  }),
];
