import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  expectVisible,
  launch,
  scroll,
  tap,
  text,
  textMatches,
  textStartsWith,
} from '@blinkbitcoin/story-contract/dsl';
import {
  emptyAppMap,
  i18nStringCatalog,
  jsonAppMap,
  stepTester,
} from '@blinkbitcoin/story-contract/testing';
import appMap from '../../app-map.mts';
import en from '../../app-strings.mts';
import slice from './navigation.mts';

const catalog = i18nStringCatalog(en);
const steps = stepTester(slice, catalog, jsonAppMap(appMap));
const lost = stepTester(slice, catalog, emptyAppMap());

describe('the steps of getting around', () => {
  it('reaches a screen by the app map, quoted or not, and never without a way', async () => {
    const settings = await steps.actions('Given I am on "Settings"');
    assert.ok(settings.length > 1);
    for (const line of [
      'Given I am on Settings',
      'When they open Settings',
      'When I open "Settings"',
    ])
      assert.deepEqual(await steps.actions(line), settings, line);
    const resolution = await lost.resolve('Given I am on "Settings"');
    assert.ok(resolution.kind === 'pending');
    assert.equal(resolution.steps[0]?.kind, 'unknown-screen');
  });

  it('taps what is no screen of the map', async () => {
    assert.deepEqual(await steps.actions('When I open "Cancel"'), [tap(text('Cancel'))]);
    assert.deepEqual(await steps.actions('When I open "Cancel" and tap "Send"'), [
      tap(text('Cancel')),
      tap(text('Send')),
    ]);
  });

  it('finds a row of Settings by its text, or by its label when the app adds a value', async () => {
    const settings = await steps.actions('When I open Settings');
    const row = async (label: string) => {
      const actions = await steps.actions(`When I open Settings and tap "${label}"`);
      assert.deepEqual(actions.slice(0, settings.length), settings);
      return actions.slice(settings.length);
    };
    assert.deepEqual(await row('Send'), [scroll(text('Send')), tap(text('Send'))]);
    const language = textStartsWith('Language: ');
    assert.deepEqual(await row('Language'), [scroll(language), tap(language)]);
    assert.deepEqual(await row('Language: Set by OS'), [
      scroll(language),
      expectVisible(textMatches('.*Set by OS')),
      tap(language),
    ]);
    const nowhere = await lost.resolve('When I tap "Stable Balance" in Settings');
    assert.equal(nowhere.kind, 'pending');
  });

  it('comes back to a running app without clearing it, and knows Home by its two actions', async () => {
    assert.deepEqual(await steps.actions('When I open the app'), [
      launch({ clearState: false, stopApp: true }),
    ]);
    assert.deepEqual(await steps.actions('Then Home loads'), [
      expectVisible(text('Send')),
      expectVisible(text('Receive')),
    ]);
  });
});
