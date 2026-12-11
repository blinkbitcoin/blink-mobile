import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fail, StoryContractError } from '../../../src/domain/errors.mts';

describe('fail', () => {
  it('throws a StoryContractError carrying its code', () => {
    assert.throws(
      () => fail('drift', 'out of date'),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'drift' &&
        error.message === 'out of date' &&
        error.name === 'StoryContractError',
    );
  });
});
