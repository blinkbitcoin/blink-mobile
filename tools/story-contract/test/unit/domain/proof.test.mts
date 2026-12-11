import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { proofAfter } from '../../../src/domain/ir.mts';
import {
  expectEnabled,
  expectNotVisible,
  expectVisible,
  launch,
  runFixture,
  tap,
  text,
} from '../../../src/dsl/index.mts';

const SHOWN = expectVisible(text('Settings'));
const ABSENT = expectNotVisible(text('Mode'));

describe('proofAfter', () => {
  it('lets an absence check stand once something on the screen was seen to show', () => {
    assert.deepEqual(proofAfter(false, [tap(text('Settings')), SHOWN, ABSENT]), {
      proven: true,
      unproven: null,
    });
    assert.deepEqual(proofAfter(false, [expectEnabled(text('Next')), ABSENT]).unproven, null);
    assert.deepEqual(
      proofAfter(true, [runFixture('x'), ABSENT]).unproven,
      null,
      'a fixture is no move',
    );
  });

  it('names the first absence check no proof came before, a move or launch taking the proof away', () => {
    assert.equal(proofAfter(false, [ABSENT]).unproven, ABSENT);
    assert.equal(proofAfter(true, [tap(text('Map')), ABSENT, SHOWN, ABSENT]).unproven, ABSENT);
    assert.deepEqual(proofAfter(true, [launch()]), { proven: false, unproven: null });
  });
});
