import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  a11y,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  tap,
  text,
  textMatches,
  textStartsWith,
} from '@blinkbitcoin/story-contract/dsl';
import { emptyAppMap, i18nStringCatalog, stepTester } from '@blinkbitcoin/story-contract/testing';
import en, { appString } from '../../app-strings.mts';
import slice from './assertions.mts';

const steps = stepTester(slice, i18nStringCatalog(en), emptyAppMap());
const actions = (line: string) => steps.actions(`Then ${line}`);
const seen = (...labels: string[]) => labels.map((label) => expectVisible(text(label)));

describe('the steps of what a person sees', () => {
  it('looks for every text a step names', async () => {
    assert.deepEqual(await actions('I see "Send"'), seen('Send'));
    assert.deepEqual(await actions('I see "Send" and "Receive"'), seen('Send', 'Receive'));
    assert.deepEqual(
      await actions('I see "Send", "Receive" and "Cancel"'),
      seen('Send', 'Receive', 'Cancel'),
    );
    assert.deepEqual(await actions('I see "Send" with "Receive"'), seen('Send', 'Receive'));
    assert.deepEqual(await actions('the "Send" row reads "Receive"'), seen('Send', 'Receive'));
  });

  it('allows an icon before the few lines that have one, and nowhere else', async () => {
    assert.deepEqual(await actions('I see "Your account has more than $5"'), [
      expectVisible(textMatches('.*Your account has more than \\$5')),
    ]);
  });

  it("finds a toast by its message, after its title and before the message's own end", async () => {
    const pattern = '(.*\\. )?Send[\\s\\S]*';
    assert.deepEqual(await actions('the toast "Send" appears'), [
      expectVisible(textMatches(pattern)),
    ]);
    assert.deepEqual(await actions('a toast reads text "Send"'), [
      expectVisible(dynamicTextMatches(pattern)),
    ]);
  });

  it('reads a composed row by its label and its value', async () => {
    const row = [
      expectVisible(textStartsWith('Language: ')),
      expectVisible(textMatches('.*Set by OS')),
    ];
    assert.deepEqual(await actions('the row reads "Language: Set by OS"'), row);
    assert.deepEqual(await actions('"Balance" reads "Language: Set by OS"'), row);
  });

  it('checks whether a control can be used, and that one is not there', async () => {
    assert.deepEqual(await actions('"Send" is disabled'), [expectDisabled(text('Send'))]);
    assert.deepEqual(await actions('the "Send" button is disabled'), [
      expectDisabled(text('Send')),
    ]);
    assert.deepEqual(await actions('the button reads "Send" and is disabled'), [
      expectDisabled(text('Send')),
    ]);
    for (const wallet of ['Bitcoin', 'Dollar'])
      assert.deepEqual(await actions(`"${wallet}" is disabled`), [
        expectDisabled(dynamicText('Toggle wallet')),
      ]);
    assert.deepEqual(await actions('"Send" is enabled'), [expectEnabled(text('Send'))]);
    assert.deepEqual(await actions('the "Send" button is enabled'), [expectEnabled(text('Send'))]);
    for (const line of [
      'there is no "Send" row',
      'there is no "Send" button',
      'no "Send" button is shown',
    ])
      assert.deepEqual(await actions(line), [expectNotVisible(text('Send'))], line);
  });

  it('checks the order of what is on the screen', async () => {
    assert.deepEqual(await actions('the top row shows "Send" and the bottom row shows "Receive"'), [
      expectVisible(text('Send')),
      expectBelow(text('Receive'), text('Send')),
    ]);
    assert.deepEqual(
      await actions('the top row shows text "BTC" and the bottom row shows text "EUR"'),
      [expectVisible(dynamicText('BTC')), expectBelow(dynamicText('EUR'), dynamicText('BTC'))],
    );
    const accounts = text(appString('common.accounts'));
    assert.deepEqual(
      await actions('the profile screen opens with an "Add account" button at the bottom'),
      [expectVisible(accounts), expectBelow(text('Add account'), accounts)],
    );
  });

  it('knows a screen by what only it shows', async () => {
    assert.deepEqual(
      await actions(
        'the "Send" screen opens with the "Biometric", "PIN code" and "Cancel" switches',
      ),
      [
        expectVisible(text('Send')),
        ...['Biometric', 'PIN code', 'Cancel'].map((label) => expectSwitch(text(label))),
      ],
    );
    assert.deepEqual(await actions('the Get Started screen opens'), [
      expectVisible(a11y(appString('GetStartedScreen.logoLabel'))),
      expectVisible(text(appString('GetStartedScreen.createAccount'))),
    ]);
    const empty = await actions('the Send to screen opens with nothing entered');
    assert.deepEqual(empty.at(-1), expectVisible(text(appString('SendBitcoinScreen.placeholder'))));
    assert.deepEqual(
      await actions('"Cancel" takes me back to the Send to screen with nothing entered'),
      [tap(text('Cancel')), ...empty],
    );
    assert.deepEqual(await actions('the login method screen opens'), [
      expectVisible(text(appString('LoginMethodScreen.title'))),
    ]);
    assert.deepEqual(await actions('the modal closes and nothing is shared'), [
      expectNotVisible(text(appString('support.exportLogsTitle'))),
    ]);
  });
});
