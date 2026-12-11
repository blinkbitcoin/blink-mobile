import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCliArgs } from '../../../src/cli/args.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';

const isUsage = (error: unknown) => error instanceof StoryContractError && error.code === 'usage';

describe('parseCliArgs', () => {
  it('reads a full import command', () => {
    assert.deepEqual(
      parseCliArgs(['import', '--config', 'c.mts', '--ref', 'v1', '--check', '--skip-unavailable']),
      {
        command: 'import',
        config: 'c.mts',
        ref: 'v1',
        check: true,
        skipUnavailable: true,
        help: false,
      },
    );
  });

  it('defaults what is left out', () => {
    assert.deepEqual(parseCliArgs(['-h']), {
      command: null,
      config: null,
      ref: null,
      check: false,
      skipUnavailable: false,
      help: true,
    });
  });

  it('refuses unknown options and more than one command', () => {
    assert.throws(() => parseCliArgs(['import', '--nope']), isUsage);
    assert.throws(() => parseCliArgs(['import', 'compile']), isUsage);
  });
});
