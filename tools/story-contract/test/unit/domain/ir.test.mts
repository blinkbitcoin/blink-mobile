import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fixturesOf, isSelector, selectorsOf } from '../../../src/domain/ir.mts';
import { runFixture, scroll, tap, text, type } from '../../../src/dsl/index.mts';

describe('plan IR helpers', () => {
  it('tells a selector from anything else', () => {
    assert.ok(isSelector(text('Send')));
    for (const value of [null, 'Send', { kind: 'text' }, { kind: 'css', value: 'x' }, 3])
      assert.ok(!isSelector(value), JSON.stringify(value));
  });

  it('lists the selectors an action names', () => {
    assert.deepEqual(selectorsOf(type('maria', text('To'))), [text('To')]);
    assert.deepEqual(selectorsOf(scroll()), []);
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
});
