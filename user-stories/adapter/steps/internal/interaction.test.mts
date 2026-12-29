import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  a11y,
  back,
  expectVisible,
  hideKeyboard,
  runFixture,
  scroll,
  tap,
  text,
  type,
} from '@blinkbitcoin/story-contract/dsl';
import {
  emptyAppMap,
  i18nStringCatalog,
  jsonAppMap,
  stepTester,
} from '@blinkbitcoin/story-contract/testing';
import appMap from '../../app-map.mts';
import en from '../../app-strings.mts';
import slice from './interaction.mts';

const catalog = i18nStringCatalog(en);
const steps = stepTester(slice, catalog, jsonAppMap(appMap));

describe('the steps of tapping, typing and going back', () => {
  it('taps and types in the order the story says', async () => {
    assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
    assert.deepEqual(await steps.actions('When I tap "Send" and "Receive"'), [
      tap(text('Send')),
      tap(text('Receive')),
    ]);
    assert.deepEqual(await steps.actions('When I type "maria"'), [type('maria')]);
    assert.deepEqual(await steps.actions('When I enter "maria"'), [type('maria')]);
    assert.deepEqual(await steps.actions('When I type "maria" and press "Send"'), [
      type('maria'),
      tap(text('Send')),
    ]);
    assert.deepEqual(await steps.actions('When I press back'), [back()]);
  });

  it('makes the name taken before it is typed, and finds the address button by its label', async () => {
    const line = (button: string) =>
      `When I type a name that already belongs to someone and tap "${button}"`;
    const taken = [runFixture('user', { username: 'maria' }), type('maria'), hideKeyboard()];
    assert.deepEqual(await steps.actions(line('Next')), [...taken, tap(text('Next'))]);
    assert.deepEqual(await steps.actions(line('Set Lightning address')), [
      ...taken,
      tap(a11y('Set Lightning address, Confirm')),
    ]);
  });

  it('opens a modal the way a person gets to it, and only with a way to its screen', async () => {
    const ends = {
      'I type "123" in the phone field': [type('123', a11y('Phone Number')), hideKeyboard()],
      'the "Set Lightning address" modal is open': [
        tap(text('Create Lightning address')),
        expectVisible(text('Set Lightning address')),
        tap(text('SatoshiNakamoto')),
      ],
      'the "Share your wallet logs" modal is open': [
        scroll(text('Download logs')),
        tap(text('Download logs')),
        expectVisible(text('Share your wallet logs')),
      ],
    };
    const lost = stepTester(slice, catalog, emptyAppMap());
    for (const [step, end] of Object.entries(ends)) {
      const actions = await steps.actions(`Given ${step}`);
      assert.deepEqual(actions.slice(-end.length), end, step);
      assert.ok(actions.length > end.length, step);
      const resolution = await lost.resolve(`Given ${step}`);
      assert.ok(resolution.kind === 'pending', step);
      assert.equal(resolution.steps[0]?.kind, 'unknown-screen', step);
    }
  });
});
