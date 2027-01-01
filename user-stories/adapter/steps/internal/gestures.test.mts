import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  a11y,
  expectSwitch,
  expectVisible,
  setNetwork,
  setSwitch,
  swipe,
  tap,
  text,
  wait,
} from '@blinkbitcoin/story-contract/dsl';
import {
  emptyAppMap,
  i18nStringCatalog,
  jsonAppMap,
  stepTester,
} from '@blinkbitcoin/story-contract/testing';
import appMap from '../../app-map.mts';
import en from '../../app-strings.mts';
import slice from './gestures.mts';

const steps = stepTester(slice, i18nStringCatalog(en), jsonAppMap(appMap));
const PIN = ['1', '2', '3', '4'].map((digit) => tap(text(digit)));
const PIN_ON = setSwitch(a11y('PIN code'), true, [
  expectVisible(text('Set your PIN code')),
  ...PIN,
  expectVisible(text('Verify your PIN code')),
  ...PIN,
]);

describe('the steps made with a finger, a switch or the network', () => {
  it('slides, pulls and expands', async () => {
    const [seen, rest, slide] = await steps.actions('When I slide to send');
    assert.ok(seen?.kind === 'expectVisible');
    assert.deepEqual(rest, wait(500));
    // The handle carries the same words, as the label a screen reader says.
    assert.deepEqual(slide, swipe('right', a11y(seen.target.value)));
    assert.deepEqual(await steps.actions('When I pull the list down'), [swipe('down')]);
    assert.deepEqual(await steps.actions('When I expand the place sheet'), [
      swipe('up', text('Navigate')),
    ]);
  });

  it('turns a switch, and answers what the app asks only where it asks', async () => {
    assert.deepEqual(await steps.actions('When I switch "PIN code" on'), [PIN_ON]);
    assert.deepEqual(await steps.actions('When I switch "PIN code" off'), [
      setSwitch(a11y('PIN code'), false),
    ]);
    assert.deepEqual(await steps.actions('When I switch "Biometric" on'), [
      setSwitch(a11y('Biometric'), true),
    ]);
  });

  it('checks a switch at once, or after watching that it stays', async () => {
    const off = expectSwitch(a11y('Biometric'), false);
    assert.deepEqual(await steps.actions('Then "Biometric" is off'), [off]);
    assert.deepEqual(await steps.actions('Then "Biometric" stays off'), [wait(5000), off]);
  });

  it('starts on a screen with a switch set, when there is a way to the screen', async () => {
    const line = 'Given I am on "Settings" with "PIN code" on';
    const actions = await steps.actions(line);
    assert.deepEqual(actions.at(-1), PIN_ON);
    assert.ok(actions.length > 1);
    const lost = await stepTester(slice, i18nStringCatalog(en), emptyAppMap()).resolve(line);
    assert.ok(lost.kind === 'pending');
    assert.equal(lost.steps[0]?.kind, 'unknown-screen');
  });

  it('takes the connection away and gives it back', async () => {
    assert.deepEqual(await steps.actions('Given no connection'), [setNetwork(false)]);
    assert.deepEqual(await steps.actions('When the connection drops'), [setNetwork(false)]);
    assert.deepEqual(await steps.actions('When the connection returns'), [setNetwork(true)]);
    assert.deepEqual(await steps.actions('When the connection returns and the user taps "Send"'), [
      setNetwork(true),
      tap(text('Send')),
    ]);
  });
});
