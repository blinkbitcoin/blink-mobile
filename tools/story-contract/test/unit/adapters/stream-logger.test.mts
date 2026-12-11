import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { streamLogger } from '../../../src/adapters/stream-logger.mts';

describe('StreamLogger', () => {
  it('writes information to out, warnings and errors to err', () => {
    const out: string[] = [];
    const err: string[] = [];
    const logger = streamLogger(
      { write: (text) => out.push(text) },
      { write: (text) => err.push(text) },
    );
    logger.info('done');
    logger.warn('careful');
    logger.error('broken');
    assert.deepEqual(out, ['done\n']);
    assert.deepEqual(err, ['warning: careful\n', 'error: broken\n']);
  });
});
