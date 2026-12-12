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
        strict: false,
        area: null,
        id: null,
        runtime: false,
        dryRun: false,
        help: false,
        llm: false,
        provider: null,
        top: null,
        order: 'unlock',
        mode: 'steps',
        maxCost: null,
        maxRequests: null,
        target: null,
        port: 4010,
        device: null,
        coverage: false,
      },
    );
  });

  it('reads the compile and run options', () => {
    const args = parseCliArgs(['compile', '--strict', '--area', 'send', '--id', 'send-001']);
    assert.deepEqual(
      [args.command, args.strict, args.area, args.id],
      ['compile', true, 'send', 'send-001'],
    );
    const run = parseCliArgs(['run', '--runtime', '--dry-run', '--coverage']);
    assert.deepEqual([run.runtime, run.dryRun, run.coverage], [true, true, true]);
  });

  it('defaults what is left out', () => {
    assert.deepEqual(parseCliArgs(['-h']), {
      command: null,
      config: null,
      ref: null,
      check: false,
      skipUnavailable: false,
      strict: false,
      area: null,
      id: null,
      runtime: false,
      dryRun: false,
      help: true,
      llm: false,
      provider: null,
      top: null,
      order: 'unlock',
      mode: 'steps',
      maxCost: null,
      maxRequests: null,
      target: null,
      port: 4010,
      device: null,
      coverage: false,
    });
  });

  it('reads the order propose takes the patterns in, and refuses another', () => {
    assert.equal(parseCliArgs(['propose', '--order', 'frequency']).order, 'frequency');
    assert.equal(parseCliArgs(['propose', '--mode', 'classify']).mode, 'classify');
    assert.throws(
      () => parseCliArgs(['propose', '--mode', 'guess']),
      /--mode takes steps or classify/,
    );
    assert.throws(
      () => parseCliArgs(['propose', '--order', 'random']),
      (error: unknown) =>
        isUsage(error) &&
        (error as Error).message === '--order takes unlock or frequency, not "random"',
    );
  });

  it('refuses unknown options and more than one command', () => {
    assert.throws(() => parseCliArgs(['import', '--nope']), isUsage);
    assert.throws(() => parseCliArgs(['import', 'compile']), isUsage);
  });
});
