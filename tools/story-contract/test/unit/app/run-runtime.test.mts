import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compileFlows } from '../../../src/app/compile-flows.mts';
import { plansOf } from '../../../src/app/resolve-plans.mts';
import { assertDryRun, runRuntime } from '../../../src/app/run-runtime.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { ALL_FLOWS } from '../../../src/domain/flows.mts';
import { emitter, resolvedFixtures } from '../../support/contract.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const tree = (files: Map<string, Uint8Array>, root: string) =>
  new Map(
    [...files]
      .filter(([path]) => path.startsWith(`${root}/`))
      .map(([path, bytes]) => [path.slice(root.length + 1), bytes]),
  );

describe('runtime mode', () => {
  it('emits the same plans, as the same files, as compile-time mode', async () => {
    const fs = memoryFileSystem();
    const { outcomes } = await resolvedFixtures(fs);
    await compileFlows({ fs, emitter }, outcomes, {
      directory: '/f',
      scope: ALL_FLOWS,
      check: false,
      strict: false,
      orphans: [],
    });
    const result = await runRuntime({ fs, emitter }, outcomes);
    assert.match(result.directory, /^\/tmp\/story-contract-run-\d+$/);
    assert.deepEqual(result.plans, plansOf(outcomes));
    assert.equal(result.files, 4);
    assert.deepEqual(tree(fs.files, result.directory), tree(fs.files, '/f'));
  });

  it('only dry-runs for now', () => {
    assert.doesNotThrow(() => assertDryRun(true));
    assert.throws(
      () => assertDryRun(false),
      (error: unknown) => error instanceof StoryContractError && error.code === 'unsupported',
    );
  });
});
