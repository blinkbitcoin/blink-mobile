import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chainResolver } from '../../../src/app/chain-resolver.mts';
import { overrideOrphans, overrideResolver } from '../../../src/app/override-resolver.mts';
import type { StoryScenarios } from '../../../src/app/read-stories.mts';
import type { Override } from '../../../src/domain/override.mts';
import { ABSTAIN, type Resolution } from '../../../src/domain/resolution.mts';
import { back } from '../../../src/dsl/index.mts';
import type { ScenarioInput, StepResolver } from '../../../src/ports/step-resolver.mts';

const input: ScenarioInput = {
  storyId: 'send-001',
  slug: 'pay',
  namespace: null,
  scenario: { name: 'Pay', steps: [], hash: 'sha256:now' },
};

const OVERRIDE: Override = {
  file: 'send-001--pay.yaml',
  hash: 'sha256:now',
  actions: [back()],
  requirements: [],
};

const answering = (resolution: Resolution): StepResolver & { calls: number } => {
  const resolver = {
    calls: 0,
    resolve: async () => {
      resolver.calls += 1;
      return resolution;
    },
  };
  return resolver;
};

const PLAN: Resolution = { kind: 'resolved', actions: [back()], requirements: [], by: 'library' };
const PENDING: Resolution = {
  kind: 'pending',
  steps: [{ step: 'When I fly', kind: 'unmatched', detail: '' }],
};

describe('OverrideResolver', () => {
  it('answers with the override pinned to the scenario', async () => {
    assert.deepEqual(await overrideResolver([OVERRIDE]).resolve(input), {
      kind: 'resolved',
      actions: [back()],
      requirements: [],
      by: 'override send-001--pay.yaml',
    });
  });

  it('abstains without an override', async () => {
    assert.deepEqual(await overrideResolver([]).resolve(input), ABSTAIN);
  });

  it('holds a stale override for review, naming the file and both hashes', async () => {
    assert.deepEqual(
      await overrideResolver([{ ...OVERRIDE, hash: 'sha256:then' }]).resolve(input),
      {
        kind: 'stale',
        stale: {
          kind: 'override',
          entry: 'override send-001--pay.yaml',
          was: 'sha256:then',
          now: 'sha256:now',
        },
      },
    );
  });

  it('lists an override no scenario has', () => {
    const stories = [
      { entry: { id: 'send-001' }, scenarios: [{ slug: 'pay' }] },
    ] as unknown as StoryScenarios[];
    assert.deepEqual(overrideOrphans([OVERRIDE], stories), []);
    assert.deepEqual(overrideOrphans([{ ...OVERRIDE, file: 'send-001--old.yaml' }], stories), [
      { entry: 'override send-001--old.yaml' },
    ]);
  });
});

describe('ChainResolver', () => {
  it('takes the first plan, asking no further', async () => {
    const library = answering(PLAN);
    const llm = answering(PLAN);
    assert.deepEqual(
      await chainResolver({ override: answering(ABSTAIN), library, llm }).resolve(input),
      PLAN,
    );
    assert.equal(llm.calls, 0);
  });

  it('asks the LLM slot when the library has no plan, and keeps the first pending', async () => {
    const llm = answering(PLAN);
    const chain = chainResolver({ override: answering(ABSTAIN), library: answering(PENDING), llm });
    assert.deepEqual(await chain.resolve(input), PLAN);
    const none = chainResolver({
      override: answering(ABSTAIN),
      library: answering(PENDING),
      llm: answering(ABSTAIN),
    });
    assert.deepEqual(await none.resolve(input), PENDING);
  });

  it('stops at a stale override: the scenario needs review, not a library plan', async () => {
    const stale: Resolution = {
      kind: 'stale',
      stale: { kind: 'override', entry: 'override x.yaml', was: 'sha256:a', now: 'sha256:b' },
    };
    const library = answering(PLAN);
    assert.deepEqual(
      await chainResolver({ override: answering(stale), library }).resolve(input),
      stale,
    );
    assert.equal(library.calls, 0);
  });

  it('answers pending with no steps when every resolver abstains', async () => {
    const chain = chainResolver({ override: answering(ABSTAIN), library: answering(ABSTAIN) });
    assert.deepEqual(await chain.resolve(input), { kind: 'pending', steps: [] });
  });
});
