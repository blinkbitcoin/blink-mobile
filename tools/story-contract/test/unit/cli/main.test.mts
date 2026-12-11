import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('main', () => {
  it('runs the CLI on the process arguments and sets the exit code', async () => {
    const argv = process.argv;
    const write = process.stdout.write;
    const printed: string[] = [];
    process.argv = [argv[0] ?? 'node', 'story-contract', '--help'];
    process.stdout.write = ((text: string) =>
      printed.push(text) > 0) as typeof process.stdout.write;
    try {
      await import('../../../src/cli/main.mts');
    } finally {
      process.argv = argv;
      process.stdout.write = write;
    }
    assert.equal(process.exitCode, 0);
    assert.match(printed.join(''), /^Usage: story-contract import/);
  });
});
