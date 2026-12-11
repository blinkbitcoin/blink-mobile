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

  it('opens up to everything when there is no catalog', () => {
    assert.ok(openStringCatalog().has('anything'));
  });
});
