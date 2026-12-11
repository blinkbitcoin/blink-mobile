import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nodeRuntime } from '../../../src/cli/runtime.mts';

describe('nodeRuntime.untilStopped', () => {
  it('settles on SIGTERM or SIGINT, and stops listening for both', async () => {
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      const before = process.listenerCount('SIGINT') + process.listenerCount('SIGTERM');
      const stopped = nodeRuntime().untilStopped();
      process.emit(signal);
      await stopped;
      assert.equal(process.listenerCount('SIGINT') + process.listenerCount('SIGTERM'), before);
    }
  });
});
