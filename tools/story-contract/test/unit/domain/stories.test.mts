import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import type { ManifestEntry } from '../../../src/domain/manifest.mts';
import { assertUniqueIds, summarize } from '../../../src/domain/stories.mts';
import { story } from '../../support/builders.mts';

describe('assertUniqueIds', () => {
  it('passes distinct ids', () => {
    assert.doesNotThrow(() => assertUniqueIds([story(), story({ id: 'send-002' })]));
  });

  it('names both places of a duplicate', () => {
    const second = story({ origin: { file: 'send.md', line: 40 } });
    assert.throws(
      () => assertUniqueIds([story(), second]),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'duplicate-id' &&
        error.message === 'send-001 appears twice: send.md:3 and send.md:40',
    );
  });
});

const entry = (area: string, scenarios: number) =>
  ({
    area,
    scenarios: Array.from({ length: scenarios }, (_, index) => ({
      name: `${index}`,
      hash: '',
    })),
  }) as unknown as ManifestEntry;

describe('summarize', () => {
  it('counts stories, scenarios, multi-scenario stories and areas', () => {
    assert.deepEqual(summarize([entry('card', 2), entry('card', 1), entry('send', 1)]), {
      stories: 3,
      scenarios: 4,
      multiScenario: 1,
      areas: { card: 2, send: 1 },
    });
  });
});
