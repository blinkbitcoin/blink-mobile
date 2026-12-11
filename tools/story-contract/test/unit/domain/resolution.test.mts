import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describePending } from '../../../src/domain/resolution.mts';

describe('describePending', () => {
  it('says why each kind of step is pending', () => {
    const step = 'When I tap "Send"';
    assert.equal(
      describePending({ step, kind: 'unmatched', detail: '' }),
      `no step matches: ${step}`,
    );
    assert.equal(
      describePending({ step, kind: 'declined', detail: "'I tap {string}' (a.mts)" }),
      `'I tap {string}' (a.mts) has no plan for: ${step}`,
    );
    assert.equal(
      describePending({ step, kind: 'unknown-text', detail: 'Send' }),
      `text not in app: "Send" (${step})`,
    );
    assert.equal(
      describePending({
        step: 'Given I am on "Card fees"',
        kind: 'unknown-screen',
        detail: 'screen not in the app map: "Card fees"',
      }),
      'screen not in the app map: "Card fees" (Given I am on "Card fees")',
    );
    assert.equal(
      describePending({ step: 'When I open Settings', kind: 'mid-scenario', detail: 'moved' }),
      'moved (When I open Settings)',
    );
    assert.equal(
      describePending({ step: 'Then no "Mode"', kind: 'unproven-absence', detail: 'unproven' }),
      'unproven (Then no "Mode")',
    );
  });
});
