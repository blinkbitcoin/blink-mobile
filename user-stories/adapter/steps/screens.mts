// Domain- and screen-specific step matchers consolidated from accepted proposals.
import {
  a11y,
  device,
  expectNotVisible,
  expectVisible,
  fixture,
  Given,
  hideKeyboard,
  launch,
  runFixture,
  scroll,
  setDevSwitch,
  step,
  Then,
  tap,
  text,
  textMatches,
  type,
  When,
} from '@blinkbitcoin/story-contract/dsl';
import { appString } from '../app-strings.mts';

/**
 * The receive screen's title is the route's ("Receive Bitcoin") only until the screen names
 * the invoice it shows: Lightning invoice, Lightning address or Bitcoin on-chain.
 */
const RECEIVE_TITLES = ['lightningInvoice', 'lightningAddress', 'bitcoinOnchain']
  .map((key) => appString(`ReceiveScreen.${key}`).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

export default [
  // Preconditions
  Given('I am logged in', () => [], { fixtures: [fixture('account', {})] }),
  Given('I am logged in and no notification category is disabled', () => [], {
    fixtures: [fixture('account', {})],
  }),
  Given('neither biometrics nor a PIN is set', () => []),
  Given('the non-custodial feature is disabled by remote configuration', () => [
    setDevSwitch('non-custodial', false),
  ]),
  Given('a Lightning invoice is shown', ({ navigateTo }) => {
    const receive = navigateTo('Receive');
    return receive === null ? null : [...receive, expectVisible(text('Lightning invoice'))];
  }),
  Given(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: Cucumber expression literal `$` before `{int}`
    'a Blink user with 0 sats and ${int} in the dollar wallet who never flipped the direction',
    (dollars, { namespace }) => [
      runFixture('account', {
        kind: namespace === 'non-custodial' ? 'non-custodial' : 'custodial',
        usdCents: String(Number(dollars) * 100),
      }),
    ],
  ),

  // Actions
  When('I restart the app', () => [launch({ clearState: false, stopApp: true })]),
  step('I type {string} in the {string} field', (value, field) => [
    type(value, text(field)),
    hideKeyboard(),
  ]),
  When('I tick {string} and press {string}', (box, label) => [tap(text(box)), tap(text(label))]),
  When('the user taps the copy icon on the {string} row', (row) => [tap(a11y(`Copy ${row}`))]),
  When('the user taps the arrow icon on the {string} row', (entry) => [
    scroll(a11y(`Open ${entry} in browser`)),
    tap(a11y(`Open ${entry} in browser`)),
  ]),
  When('the receipt opens', () => [
    expectVisible(text('Amount')),
    expectVisible(text('Recipient')),
  ]),

  // Screen & element assertions
  Then('I am on Home', () => [
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
  ]),
  Then('the Transfer screen opens', () => [expectVisible(text('Transfer funds'))]),
  Then('the send destination screen opens', () => [expectVisible(text('Send to'))]),
  Then('the receive screen opens', () => [expectVisible(textMatches(RECEIVE_TITLES))]),
  Then('the receipt opens', () => [
    expectVisible(text('Amount')),
    expectVisible(text('Recipient')),
  ]),
  // The screen draws no title: its button for a photo is what says where one is.
  Then(
    'the QR scanner opens',
    () => [expectVisible(a11y(appString('ScanningQRCodeScreen.openGallery')))],
    {
      requires: [device('camera')],
    },
  ),
  Then('the login method screen opens in create-account mode', () => [
    expectVisible(text('Select preferred login method.')),
  ]),
  Then('the Terms and Conditions screen opens', () => [
    expectVisible(text('Terms and Conditions')),
    expectVisible(text('Accept')),
  ]),
  Then('the full onboarding flow opens', () => [expectVisible(text('Full onboarding'))]),
  Then('the slider reads {string}', (label) => [expectVisible(text(label))]),
  Then('the secondary button reads {string}', (label) => [expectVisible(text(label))]),
  Then('I see {string} with a {string} button', (message, label) => [
    expectVisible(text(message)),
    expectVisible(text(label)),
  ]),
  Then('there is no {string} group', (label) => [expectNotVisible(text(label))]),
  Then('the next cold start opens the app without asking for a PIN', () => [
    launch({ clearState: false }),
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
    expectNotVisible(text('Enter your PIN code')),
  ]),
  Then(
    'the next cold start opens the app without a biometric prompt',
    () => [
      launch({ clearState: false }),
      expectVisible(text('Send')),
      expectVisible(text('Receive')),
      expectNotVisible(text('Authenticate to continue')),
    ],
    { requires: [device('biometrics')] },
  ),
];
