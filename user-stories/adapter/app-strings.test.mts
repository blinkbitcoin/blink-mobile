import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import en, { appString } from './app-strings.mts';

describe('appString', () => {
  it('reads a string of the English locale by its path', () => {
    const locale = en as unknown as Record<string, Record<string, unknown>>;
    assert.equal(appString('HomeScreen.send'), locale.HomeScreen?.send);
    assert.equal(typeof locale.HomeScreen?.send, 'string');
  });

  it('fails on a path that is not a string', () => {
    assert.throws(() => appString('HomeScreen'), /app\/i18n\/en has no string at HomeScreen/);
    assert.throws(() => appString('NoSuchScreen.title'), /no string at NoSuchScreen\.title/);
  });
});
