import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  i18nStringCatalog,
  openStringCatalog,
  stringsOf,
} from '../../../src/adapters/i18n-string-catalog.mts';

const LOCALE = {
  HomeScreen: { send: 'Send', title: 'Home' },
  Earn: { reward: 'You earned {amount: string} (1.5%)', nested: { deep: 'Deep [x]' } },
  plural: 'You have {count} {{item|items}}',
  count: 3,
  nothing: null,
};

describe('I18nStringCatalog', () => {
  it('collects every string leaf, depth first', () => {
    assert.deepEqual(stringsOf(LOCALE), [
      'Send',
      'Home',
      'You earned {amount: string} (1.5%)',
      'Deep [x]',
      'You have {count} {{item|items}}',
    ]);
  });

  it('has a string in any case, and a translation with its placeholders filled in', () => {
    const catalog = i18nStringCatalog(LOCALE);
    for (const value of ['Send', 'SEND', 'Deep [x]', 'You earned $5.00 (1.5%)', 'You have 3 items'])
      assert.ok(catalog.has(value), value);
    for (const value of ['Sen', 'Send it', 'You earned  (1.5%)', 'Deep x', 'maria'])
      assert.ok(!catalog.has(value), value);
  });

  it('matches a pattern against its strings as written, placeholders included', () => {
    const catalog = i18nStringCatalog(LOCALE);
    assert.ok(catalog.matches(/^you earned .+ \(1\.5%\)$/i));
    assert.ok(catalog.matches(/^Deep/));
    assert.ok(!catalog.matches(/^You earned \$5/));
  });

  it('lists its strings once each, in order', () => {
    assert.deepEqual(i18nStringCatalog({ a: 'Send', b: 'Home', c: 'Send' }).strings(), [
      'Send',
      'Home',
    ]);
  });

  it('opens up to everything when there is no catalog, and lists nothing', () => {
    assert.ok(openStringCatalog().has('anything'));
    assert.ok(openStringCatalog().matches(/anything/));
    assert.deepEqual(openStringCatalog().strings(), []);
  });
});
