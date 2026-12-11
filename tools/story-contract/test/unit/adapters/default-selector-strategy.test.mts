import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSelectorStrategy } from '../../../src/adapters/default-selector-strategy.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { a11y, designId, text } from '../../../src/dsl/index.mts';

describe('DefaultSelectorStrategy', () => {
  const strategy = defaultSelectorStrategy();

  it('maps text and accessibility labels as they are', () => {
    assert.deepEqual(strategy.target(text('Send')), { by: 'text', value: 'Send' });
    assert.deepEqual(strategy.target(a11y('Settings')), { by: 'label', value: 'Settings' });
  });

  it('does not support design ids yet', () => {
    assert.throws(
      () => strategy.target(designId('send-button')),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'unsupported' &&
        error.message.startsWith('designId selectors are not supported yet ("send-button")'),
    );
  });
});
