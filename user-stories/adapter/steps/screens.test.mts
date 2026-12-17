import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  a11y,
  expectNotVisible,
  expectVisible,
  hideKeyboard,
  launch,
  runFixture,
  scroll,
  setDevSwitch,
  tap,
  text,
  textMatches,
  type,
} from '../../../tools/story-contract/src/dsl/index.mts';
import {
  emptyAppMap,
  i18nStringCatalog,
  jsonAppMap,
  stepTester,
} from '../../../tools/story-contract/src/testing/index.mts';
import appMap from '../app-map.mts';
import strings from '../app-strings.mts';
import screens from './screens.mts';

const steps = stepTester(screens, i18nStringCatalog(strings));

describe('screen and domain step matchers', () => {
  it('resolves preconditions, actions, and assertions', async () => {
    const cases: readonly (readonly [string, unknown, string | null])[] = [
      ['Given I am logged in', [runFixture('account', {})], null],
      [
        'Given I am logged in and no notification category is disabled',
        [runFixture('account', {})],
        null,
      ],
      ['Given neither biometrics nor a PIN is set', [], null],
      [
        'Given the non-custodial feature is disabled by remote configuration',
        [setDevSwitch('non-custodial', false)],
        null,
      ],
      [
        'Given a Blink user with 0 sats and $5 in the dollar wallet who never flipped the direction',
        [runFixture('account', { kind: 'custodial', usdCents: '500' })],
        'custodial',
      ],
      [
        'Given a Blink user with 0 sats and $5 in the dollar wallet who never flipped the direction',
        [runFixture('account', { kind: 'non-custodial', usdCents: '500' })],
        'non-custodial',
      ],
      ['When I restart the app', [launch({ clearState: false, stopApp: true })], null],
      [
        'When I type "satoshi" in the "Search" field',
        [type('satoshi', text('Search')), hideKeyboard()],
        null,
      ],
      [
        'When I tick "Accept" and press "Continue"',
        [tap(text('Accept')), tap(text('Continue'))],
        null,
      ],
      ['When the user taps the copy icon on the "Invoice" row', [tap(a11y('Copy Invoice'))], null],
      [
        'When the user taps the arrow icon on the "Transaction" row',
        [scroll(a11y('Open Transaction in browser')), tap(a11y('Open Transaction in browser'))],
        null,
      ],
      [
        'When the receipt opens',
        [expectVisible(text('Amount')), expectVisible(text('Recipient'))],
        null,
      ],
      ['Then I am on Home', [expectVisible(text('Send')), expectVisible(text('Receive'))], null],
      ['Then the Transfer screen opens', [expectVisible(text('Transfer funds'))], null],
      ['Then the send destination screen opens', [expectVisible(text('Send to'))], null],
      [
        'Then the receive screen opens',
        [expectVisible(textMatches('Lightning invoice|Lightning address|Bitcoin onchain'))],
        null,
      ],
      [
        'Then the receipt opens',
        [expectVisible(text('Amount')), expectVisible(text('Recipient'))],
        null,
      ],
      ['Then the QR scanner opens', [expectVisible(text('Scan QR'))], null],
      [
        'Then the login method screen opens in create-account mode',
        [expectVisible(text('Select preferred login method.'))],
        null,
      ],
      [
        'Then the Terms and Conditions screen opens',
        [expectVisible(text('Terms and Conditions')), expectVisible(text('Accept'))],
        null,
      ],
      ['Then the full onboarding flow opens', [expectVisible(text('Full onboarding'))], null],
      ['Then the slider reads "Slide to send"', [expectVisible(text('Slide to send'))], null],
      [
        'Then the secondary button reads "Log in / Restore"',
        [expectVisible(text('Log in / Restore'))],
        null,
      ],
      [
        'Then I see "Send" with a "Receive" button',
        [expectVisible(text('Send')), expectVisible(text('Receive'))],
        null,
      ],
      ['Then there is no "Login methods" group', [expectNotVisible(text('Login methods'))], null],
      [
        'Then the next cold start opens the app without asking for a PIN',
        [
          launch({ clearState: false }),
          expectVisible(text('Send')),
          expectVisible(text('Receive')),
          expectNotVisible(text('Enter your PIN code')),
        ],
        null,
      ],
      [
        'Then the next cold start opens the app without a biometric prompt',
        [
          launch({ clearState: false }),
          expectVisible(text('Send')),
          expectVisible(text('Receive')),
          expectNotVisible(text('Authenticate to continue')),
        ],
        null,
      ],
    ];

    for (const [line, expected, namespace] of cases) {
      assert.deepEqual(await steps.actions(line, namespace), expected, line);
    }
  });

  it('handles navigateTo for a Lightning invoice when a route exists or declines', async () => {
    const withRoute = stepTester(screens, i18nStringCatalog(strings), jsonAppMap(appMap));
    const actions = await withRoute.actions('Given a Lightning invoice is shown', 'custodial');
    assert.deepEqual(actions.at(-1), expectVisible(text('Lightning invoice')));

    const withoutRoute = stepTester(screens, i18nStringCatalog(strings), emptyAppMap());
    assert.equal(
      (await withoutRoute.resolve('Given a Lightning invoice is shown', 'custodial')).kind,
      'pending',
    );
  });
});
