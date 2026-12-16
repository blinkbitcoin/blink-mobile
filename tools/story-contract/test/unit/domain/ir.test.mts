import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { i18nStringCatalog } from '../../../src/adapters/i18n-string-catalog.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  fixturesOf,
  isSelector,
  patternOf,
  selectorPattern,
  selectorsOf,
  unknownTexts,
} from '../../../src/domain/ir.mts';
import {
  a11y,
  back,
  designId,
  dynamicTextMatches,
  expectVisible,
  runFixture,
  scroll,
  setSwitch,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
} from '../../../src/dsl/index.mts';

describe('plan IR helpers', () => {
  it('tells a selector from anything else', () => {
    assert.ok(isSelector(text('Send')));
    assert.ok(isSelector(textStartsWith('Pay ')));
    assert.ok(isSelector(textMatches('Pay .+')));
    assert.ok(isSelector(dynamicTextMatches('Pay .+')));
    assert.throws(() => dynamicTextMatches('[unclosed'));
    for (const value of [null, 'Send', { kind: 'text' }, { kind: 'css', value: 'x' }, 3])
      assert.ok(!isSelector(value), JSON.stringify(value));
  });

  it('lists the selectors an action names', () => {
    assert.deepEqual(selectorsOf(type('maria', text('To'))), [text('To')]);
    assert.deepEqual(selectorsOf(scroll()), []);
    // A switch's follow-up names texts too: checked like any step's.
    assert.deepEqual(selectorsOf(setSwitch(a11y('PIN code'), true, [tap(text('1')), back()])), [
      a11y('PIN code'),
      text('1'),
    ]);
    assert.deepEqual(selectorsOf(tap(text('Send'))), [text('Send')]);
  });

  it('lists the fixtures a plan runs, each once', () => {
    const actions = [
      runFixture('account'),
      tap(text('x')),
      runFixture('fund'),
      runFixture('account'),
    ];
    assert.deepEqual(fixturesOf(actions), ['account', 'fund']);
  });

  it('reads a prefix or a pattern as the regular expression the whole text must match', () => {
    assert.equal(selectorPattern(textStartsWith('Pay $5 (fee)')), 'Pay \\$5 \\(fee\\).*');
    assert.equal(selectorPattern(textMatches('Pay \\d+ sats')), 'Pay \\d+ sats');
    assert.equal(selectorPattern(dynamicTextMatches('Error\\. .+')), 'Error\\. .+');
    assert.equal(selectorPattern(text('Pay')), null);
    assert.ok(patternOf(textStartsWith('pay ')).test('PAY 1,000\nsats'));
    assert.ok(!patternOf(textStartsWith('Pay')).test('To pay'));
    assert.ok(patternOf(text('a.b')).test('A.B'));
    assert.ok(!patternOf(text('a.b')).test('axb'));
  });

  it('names what the app lacks: texts and labels, then prefixes and patterns', () => {
    const catalog = i18nStringCatalog({ pay: 'Pay {amount}', send: 'Send', receive: 'Receive' });
    const actions = [
      tap(text('Send')),
      tap(a11y('Receive')),
      tap(text('Sent')),
      expectVisible(textStartsWith('Pay ')),
      expectVisible(textStartsWith('Paid ')),
      expectVisible(textMatches('Pay .+')),
      expectVisible(textMatches('Pay \\d+')),
      tap(designId('send')),
      tap(text('Sent')),
      tap(a11y('Scan')),
    ];
    assert.deepEqual(unknownTexts(actions, catalog), ['Sent', 'Paid …', '/Pay \\d+/', 'Scan']);
  });

  it('takes a prefix that is an app text and punctuation, and a pattern that is an app text with .* around it', () => {
    const catalog = i18nStringCatalog({
      language: 'Language',
      send: 'Send',
      level: 'Level {level}',
      es: 'Español',
    });
    const actions = [
      tap(textStartsWith('Language: ')),
      tap(textStartsWith('Send money to ')),
      tap(textStartsWith(': ')),
      expectVisible(textMatches('.*Level ONE')),
      expectVisible(textMatches('Espa.ol.*')),
      expectVisible(textMatches('.*Espa\\.ol')),
      expectVisible(textMatches('Level \\d+.*')),
      expectVisible(textMatches('.*.*')),
    ];
    assert.deepEqual(unknownTexts(actions, catalog), [
      'Send money to …',
      ': …',
      '/.*Espa\\.ol/',
      '/Level \\d+.*/',
    ]);
  });

  it('refuses a pattern that is no regular expression', () => {
    assert.throws(
      () => textMatches('Pay ('),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'usage' &&
        error.message.startsWith('textMatches("Pay ("): '),
    );
  });
});
