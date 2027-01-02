import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  a11y,
  background,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  hideKeyboard,
  launch,
  openLink,
  runFixture,
  scroll,
  setNetwork,
  swipe,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
  wait,
} from '@blinkbitcoin/story-contract/dsl';
import { i18nStringCatalog, stepTester } from '@blinkbitcoin/story-contract/testing';
import strings from '../app-strings.mts';
import canonical from './canonical.mts';

const steps = stepTester(canonical, i18nStringCatalog(strings));

describe('canonical step matchers', () => {
  it('resolves composable preconditions, actions, and assertions', async () => {
    const cases: readonly (readonly [string, unknown, string | null])[] = [
      ['Given my username is "satoshi"', [runFixture('account', { username: 'satoshi' })], null],
      ['Then the share sheet opens', [expectVisible(text('Close'))], null],
      ['When I close the share sheet', [tap(text('Close'))], null],
      [
        'Given the username "satoshi" is available',
        [runFixture('account', { freeUsername: 'satoshi' })],
        null,
      ],
      [
        'Given my Dollar Balance holds $5',
        [runFixture('account', { kind: 'custodial', usdCents: '500' })],
        'custodial',
      ],
      [
        'Given I have contacts "maria,jose"',
        [runFixture('account', { contacts: 'maria,jose' })],
        null,
      ],
      ['Given the user "maria" exists', [runFixture('user', { username: 'maria' })], null],
      ['When I tap text "maria"', [tap(dynamicText('maria'))], null],
      [
        'When I tap text containing "EUR - Euro"',
        [tap(dynamicTextMatches('[\\s\\S]*EUR - Euro[\\s\\S]*'))],
        null,
      ],
      ['When I tap the "Home" icon', [tap(a11y('Home'))], null],
      [
        'When I tap the "Set Lightning address" button',
        [hideKeyboard(), tap(a11y('Set Lightning address, Confirm'))],
        null,
      ],
      ['When I tap the "Confirm" action button', [tap(a11y('Confirm, PIN code'))], null],
      ['When I scroll to "Send"', [scroll(text('Send'))], null],
      [
        'When I scroll to text "Blink Internal Id"',
        [scroll(dynamicText('Blink Internal Id'))],
        null,
      ],
      ['When I scroll up to "You Earned"', [scroll(text('You Earned'), 'up')], null],
      ['When I scroll to and tap "Send"', [scroll(text('Send')), tap(text('Send'))], null],
      ['When I expand "Send"', [scroll(text('Send')), tap(text('Send'))], null],
      ['When I start the first lesson', [tap(textStartsWith('Earn '))], 'custodial'],
      ['When I start the first lesson', [tap(text('Continue'))], 'non-custodial'],
      ['When I open the quiz question', [tap(textStartsWith('Earn '))], 'custodial'],
      ['When I open the quiz question', [tap(text('Continue'))], 'non-custodial'],
      ['When I swipe left', [swipe('left')], null],
      ['When I swipe up on "pubKey"', [swipe('up', text('pubKey'))], null],
      ['When I swipe the QR code left', [swipe('left', a11y('QR code'))], null],
      [
        'When I tap the unclaimed deposits banner',
        [scroll(textStartsWith('You have ')), tap(textStartsWith('You have '))],
        null,
      ],
      ['When I tap the phone Lightning address', [tap(textStartsWith('+'))], null],
      ['When I enter "50" on the keypad', [tap(text('5')), tap(text('0'))], null],
      [
        'When I enter "0.1" on the keypad',
        [tap(text('0')), tap(dynamicText('.')), tap(text('1'))],
        null,
      ],
      ['When I clear 2 digits on the keypad', [tap(a11y('Delete')), tap(a11y('Delete'))], null],
      [
        'When I enter "50" sats on the keypad',
        [tap(dynamicText('$0.00')), tap(text('5')), tap(text('0'))],
        null,
      ],
      ['When I pull to refresh', [swipe('down')], null],
      [
        'When I slide to transfer',
        [
          expectVisible(textMatches('Transfer .+ to .+')),
          wait(1500),
          swipe('right', textMatches('Transfer .+ to .+')),
        ],
        null,
      ],
      [
        'When I slide the amount slider to the end',
        [swipe('right', a11y('Slide to select amount'))],
        null,
      ],
      ['When I tap the middle of the amount slider', [tap(a11y('Slide to select amount'))], null],
      [
        'When I confirm the recipient address',
        [tap(textMatches('.*is the right address\\.')), tap(text("I'm 100% sure"))],
        null,
      ],
      ['When I tap the pending deposit pill', [tap(textMatches('.*pending'))], null],
      [
        'When I type "bcrt1qtest" into "Bitcoin address for refund"',
        [type('bcrt1qtest', dynamicText('bcrt1q...')), hideKeyboard()],
        null,
      ],
      [
        'When I accept the card subscription terms',
        [
          tap(textStartsWith('I understand Blink Orange is free for now')),
          tap(textStartsWith('I have reviewed and agree to the')),
          tap(text('Accept')),
        ],
        null,
      ],
      [
        'When I accept the card acknowledgement terms',
        [
          tap(dynamicText('I accept the E-Sign Consent')),
          tap(dynamicText('I accept the Issuer’s Privacy Policy, and Blink Card Terms')),
          tap(textStartsWith('I certify that the information I have provided is accurate')),
          tap(textStartsWith('I acknowledge that applying for the Blink Card')),
          tap(text('Accept')),
        ],
        null,
      ],
      ['When I choose Enhanced Mode', [tap(textMatches('Enhanced\\s+Mode'))], null],
      ['When I choose Incognito Mode', [tap(textMatches('Incognito\\s+Mode'))], null],
      [
        'When I type "maria" into "Invoice or Address"',
        [type('maria', text('Invoice or Address')), hideKeyboard()],
        null,
      ],
      [
        'When I type "maria" into "Invoice or Address" keeping focus',
        [type('maria', text('Invoice or Address'))],
        null,
      ],
      ['When I type "lolita" into "Search"', [type('lolita', text('Search'))], null],
      ['When I type "000000" into "6 Digit Code"', [type('000000', text('6 Digit Code'))], null],
      ['When I type "250" into "Daily spending"', [type('250', a11y('Daily limit'))], null],
      [
        'When I type "wrong" into "Password"',
        [type('wrong', a11y('Encryption password')), hideKeyboard()],
        null,
      ],
      ['When I type "200" into "Daily ATM limits"', [type('200', a11y('Daily ATM limits'))], null],
      [
        'When I type "abc" into "Minimum amount (SAT)"',
        [type('abc', a11y('Minimum amount (SAT)'))],
        null,
      ],
      [
        'When I tap the Expiration Time selector',
        [scroll(textStartsWith('Expiration Time')), tap(textStartsWith('Expiration Time'))],
        null,
      ],
      [
        'When I type "1000" into "Bitcoin"',
        [tap(dynamicText('0 SAT')), tap(text('1')), tap(text('0')), tap(text('0')), tap(text('0'))],
        null,
      ],
      [
        'When I type "2.5" into "Dollar"',
        [tap(dynamicText('$0')), tap(text('2')), tap(dynamicText('.')), tap(text('5'))],
        null,
      ],
      [
        'When I type "hal@finney.org" into "hal@finney.org"',
        [
          runFixture('account', { freeEmail: 'hal@finney.org' }),
          type('hal@finney.org', text('hal@finney.org')),
          hideKeyboard(),
        ],
        'custodial',
      ],
      [
        'When I type "hal@finney.org" into "hal@finney.org"',
        [type('hal@finney.org', text('hal@finney.org')), hideKeyboard()],
        'logged-out',
      ],
      [
        'When I type "66667777" into "Phone Number"',
        [
          tap(textStartsWith('+')),
          wait(500),
          type('salv'),
          tap(dynamicText('El Salvador (+503)')),
          wait(500),
          hideKeyboard(),
        ],
        null,
      ],
      [
        'When I background and return to the app',
        [background(), launch({ clearState: false, stopApp: false })],
        null,
      ],
      [
        'When I leave the app for 31 seconds and return',
        [background(), wait(31000), launch({ clearState: false, stopApp: false })],
        null,
      ],
      ['When I go offline', [setNetwork(false)], null],
      ['When I go back online', [setNetwork(true)], null],
      ['When I wait 2 seconds', [wait(2000)], null],
      ['When I hide the keyboard', [hideKeyboard()], null],
      [
        'When I open the deep link "blink://people/circles"',
        [openLink('blink://people/circles')],
        null,
      ],
      [
        'Then I see text "satoshi@blink.sv"',
        [expectVisible(dynamicText('satoshi@blink.sv'))],
        null,
      ],
      [
        'Then the slider shows payment progress',
        [
          expectVisible(
            textMatches(
              '(Reviewing|Signing|Finding route|Broadcasting|Checking delivery|Almost there|Any time now|Hang tight|Still on its way).*',
            ),
          ),
        ],
        null,
      ],
      ['Then I see text starting with "Economy"', [expectVisible(textStartsWith('Economy'))], null],
      ['Then I see the "Switch to Bitcoin" icon', [expectVisible(a11y('Switch to Bitcoin'))], null],
      [
        'Then the PIN keypad is shown',
        [expectVisible(text('1')), expectVisible(text('9')), expectVisible(text('0'))],
        null,
      ],
      ['Then I do not see "Send"', [expectNotVisible(text('Send'))], null],
      [
        'Then I do not see text "satoshi@blink.sv"',
        [expectNotVisible(dynamicText('satoshi@blink.sv'))],
        null,
      ],
      ['Then there is no "Send"', [expectNotVisible(text('Send'))], null],
      ['Then there is no "Send" card', [expectNotVisible(text('Send'))], null],
      ['Then there is no "Send" section', [expectNotVisible(text('Send'))], null],
      ['Then there is no "Send" banner', [expectNotVisible(text('Send'))], null],
      ['Then "Receive" is below "Send"', [expectBelow(text('Receive'), text('Send'))], null],
      ['Then "PIN code" is switched on', [expectSwitch(text('PIN code'), true)], null],
      ['Then "PIN code" is switched off', [expectSwitch(text('PIN code'), false)], null],
      ['Then "PIN code" is a switch', [expectSwitch(text('PIN code'))], null],
      [
        'Then I see the lesson marked completed',
        [
          runFixture('account', { quizRewards: 'true' }),
          expectVisible(dynamicText('1 sat earned')),
        ],
        'custodial',
      ],
      ['Then I see the lesson marked completed', [expectVisible(text('Correct'))], 'non-custodial'],
      [
        'Then I see text "maria@blink.sv"',
        [expectVisible(dynamicText('maria@10.0.2.2:3000'))],
        'custodial',
      ],
      [
        'Then I see text "mariaa@10.0.2.2:3000 doesn\'t seem to be a Blink address that exists."',
        [
          expectVisible(
            dynamicText("mariaa@10.0.2.2:3000 doesn't seem to be a Local address that exists."),
          ),
        ],
        'custodial',
      ],
      [
        'Then I see text "maria@blink.sv"',
        [expectVisible(dynamicText('maria@blink.sv'))],
        'non-custodial',
      ],
      [
        'Then I see text "maria@10.0.2.2:3000"',
        [
          expectVisible(
            dynamicTextMatches(
              'maria@(blink\\.sv|pay\\.staging\\.blink\\.sv|staging\\.blink\\.sv|10\\.0\\.2\\.2:3000)',
            ),
          ),
        ],
        'non-custodial',
      ],
      [
        'Then I see contact handle "maria"',
        [expectVisible(dynamicText('maria@10.0.2.2:3000'))],
        'custodial',
      ],
      [
        'Given non-custodial accounts are enabled',
        [runFixture('dev-switch', { name: 'non-custodial', on: 'true' })],
        null,
      ],
      [
        'Given a sanctioned region is active',
        [runFixture('dev-switch', { name: 'sanctioned-region', on: 'true' })],
        null,
      ],
      [
        'Given live BTCMap submission is available near El Zonte',
        [runFixture('dev-switch', { name: 'btcmap-fixture', on: 'nearby' })],
        null,
      ],
      [
        'Then I see contact handle "maria"',
        [expectVisible(dynamicText('maria@blink.sv'))],
        'non-custodial',
      ],
    ];
    for (const [line, expected, namespace] of cases)
      assert.deepEqual(await steps.actions(line, namespace), expected, line);
    const completeCustodial = await steps.actions(
      'When I complete the first Learn section',
      'custodial',
    );
    assert.equal(completeCustodial.length, 34);
    const completeNonCustodial = await steps.actions(
      'When I complete the first Learn section',
      'non-custodial',
    );
    assert.equal(completeNonCustodial.length, 33);
  });

  it('sets two-factor up on the account itself, and Blink’s refusal to take it off on the network', async () => {
    assert.deepEqual(
      await steps.actions('Given the two-factor code entered to disable 2FA is wrong'),
      [runFixture('account', { twoFactor: 'true' })],
    );
    assert.deepEqual(
      await steps.actions(
        'Given the server refuses removing two-factor authentication for the balance',
      ),
      [runFixture('account', { twoFactor: 'true', faults: 'two-factor-removal-refused' })],
    );
  });

  it('declares explicit capability requirements for non-local/hardware preconditions', async () => {
    assert.equal((await steps.resolve('When I swipe diagonally')).kind, 'pending');
    assert.equal((await steps.resolve('When I swipe diagonally on "pubKey"')).kind, 'pending');
    assert.equal((await steps.resolve('When I swipe the QR code diagonally')).kind, 'pending');
    const cases: readonly (readonly [string, readonly string[], string | null])[] = [
      ['Given my username is "satoshi"', [], 'non-custodial'],
      ['Given I have contacts "maria,jose"', [], 'non-custodial'],
      ['Given my Dollar Balance holds $5', [], 'non-custodial'],
      ['Given a Blink Card backend is available', [], 'custodial'],
      ['Given a trial Level 0 device account', [], 'custodial'],
      ['Given I just upgraded a trial account to Level 1', [], 'custodial'],
      [
        'Given I just upgraded a trial account to Level 1 with email verification active',
        [],
        'custodial',
      ],
      ['Given my Inner Circle has welcomed people', [], 'custodial'],
      ['Given my Inner Circle has welcomed people in a quiet month', [], 'custodial'],
      ['Given a Spark dollar token is configured', [], 'non-custodial'],
      ['Given a funded non-custodial wallet on regtest', ['credentials:breez'], 'non-custodial'],
      ['Given a standalone bundled build is running', ['backend:bundled-js'], 'non-custodial'],
      ['Given I am on Android', ['platform:android'], 'custodial'],
      ['Given I am on an iPhone', ['platform:ios'], 'custodial'],
      ['Given the password manager is enabled on iOS', [], 'non-custodial'],
      ['Given the password manager is not enabled on iOS', [], 'non-custodial'],
      ['Given Blink is down', [], 'non-custodial'],
      ['Given the address server is down', [], 'non-custodial'],
      ['Given the list of currencies cannot be loaded', [], 'custodial'],
      ['Given creating a receive address stays pending', [], 'custodial'],
      ['Given creating a receive address stays pending', [], 'non-custodial'],
      ['Given custodial sends drop the answer', [], 'custodial'],
      ['Given custodial sends fail before sending', [], 'custodial'],
      ['Given custodial send history lookups fail', [], 'custodial'],
      ['Given network fault injection is active', ['backend:fault-injection'], 'custodial'],
      ['Given a restricted region gate is active', [], 'custodial'],
      ['Given an unrestricted region is active', [], 'logged-out'],
      ['Given live BTCMap submission is available', [], 'custodial'],
      ['Given a physical device with NFC is attached', ['physical-device:nfc'], 'custodial'],
      [
        'Given a physical device with biometrics is attached',
        ['physical-device:biometrics'],
        'custodial',
      ],
      [
        'Given a physical device with a camera is attached',
        ['physical-device:camera'],
        'custodial',
      ],
      ['Given a second custodial profile is saved', [], 'non-custodial'],
      ['Given I have completed every Learn section', [], 'custodial'],
      ['Given I have completed every Learn section', ['backend:quiz-progress'], 'non-custodial'],
      ['Given a logged-out tab session is open', [], 'logged-out'],
      ['Given quiz rewards are enabled on the backend', [], 'custodial'],
      ['When I complete the first Learn section', [], 'custodial'],
      ['When I select country "El Salvador (+503)"', [], 'logged-out'],
      ['When I tap the "Monthly spending limits" input', [], 'custodial'],
      ['When I tap the remove profile icon', [], 'custodial'],
      ['When I tap the remove profile icon', [], 'non-custodial'],
      ['Then I see a truncated invoice', [], 'custodial'],
      ['Then I see text containing "Satoshi Nakamoto"', [], 'custodial'],
      ['Then I see the lesson marked completed', [], 'custodial'],
    ];
    for (const [line, expected, namespace] of cases) {
      const resolution = await steps.resolve(line, namespace);
      assert.equal(resolution.kind, 'resolved', line);
      assert.deepEqual(
        resolution.requirements.map((requirement) => requirement.kind),
        expected,
        line,
      );
    }
  });
});
