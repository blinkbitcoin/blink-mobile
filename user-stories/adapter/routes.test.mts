import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { a11y, tap, text } from '../../tools/story-contract/src/dsl/index.mts';
import { appString } from './app-strings.mts';
import { openHome, openReceive, openScanner, openSend, openSettings, routeTo } from './routes.mts';

const HOME = tap(a11y(appString('HomeScreen.title')));
const SETTINGS = [HOME, tap(a11y(appString('SettingsScreen.title')))];

describe('routes', () => {
  it("reaches Home by its tab and Settings by Home's header icon", () => {
    assert.deepEqual(openHome(), [HOME]);
    assert.deepEqual(openSettings(), SETTINGS);
  });

  it("reaches Send, Receive and the scanner by Home's buttons", () => {
    assert.deepEqual(openSend(), [HOME, tap(text(appString('HomeScreen.send')))]);
    assert.deepEqual(openReceive(), [HOME, tap(text(appString('HomeScreen.receive')))]);
    assert.deepEqual(openScanner(), [HOME, tap(text(appString('HomeScreen.scan')))]);
  });

  it('routes to a screen by the title a story quotes, or to none', () => {
    assert.deepEqual(routeTo('Home'), [HOME]);
    assert.deepEqual(routeTo('Settings'), SETTINGS);
    assert.deepEqual(routeTo('Security and Privacy'), [
      ...SETTINGS,
      tap(text(appString('SecurityScreen.title'))),
    ]);
    assert.equal(routeTo('Card limits'), null);
  });
});
