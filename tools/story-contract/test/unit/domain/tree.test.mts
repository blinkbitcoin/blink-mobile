import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toBytes } from '../../../src/domain/text.mts';
import { diffTree, isEmptyDiff } from '../../../src/domain/tree.mts';

const file = (path: string, text: string) => ({ path, bytes: toBytes(text) });

describe('diffTree', () => {
  it('finds new, changed and removed files and leaves equal ones alone', () => {
    const existing = new Map([
      ['same.txt', toBytes('same')],
      ['changed.txt', toBytes('old')],
      ['b-gone.txt', toBytes('x')],
      ['a-gone.txt', toBytes('y')],
    ]);
    const diff = diffTree(
      [file('same.txt', 'same'), file('changed.txt', 'new'), file('new.txt', 'n')],
      existing,
    );
    assert.deepEqual(
      diff.changed.map((changed) => changed.path),
      ['changed.txt', 'new.txt'],
    );
    assert.deepEqual(diff.removed, ['a-gone.txt', 'b-gone.txt']);
    assert.equal(isEmptyDiff(diff), false);
  });

  it('is empty when the tree already matches', () => {
    const diff = diffTree([file('a', 'a')], new Map([['a', toBytes('a')]]));
    assert.equal(isEmptyDiff(diff), true);
    assert.equal(isEmptyDiff({ changed: [], removed: ['x'] }), false);
  });
});
