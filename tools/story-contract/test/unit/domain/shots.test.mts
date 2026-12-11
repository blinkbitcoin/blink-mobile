import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { parseNoShots, planShots, shotsByStory } from '../../../src/domain/shots.mts';

const file = (name: string, size = 1) => ({ name, bytes: new Uint8Array(size) });

const isSource = (error: unknown) => error instanceof StoryContractError && error.code === 'source';

describe('planShots', () => {
  it('copies under the limit and links at or over it', () => {
    const shots = [file('a-001-1.webp', 4), file('a-002-1.webp', 6)];
    assert.deepEqual(planShots(shots, 11), { mode: 'copy', count: 2, bytes: 10, limitBytes: 11 });
    assert.equal(planShots(shots, 10).mode, 'link');
    assert.deepEqual(planShots([], 1), { mode: 'copy', count: 0, bytes: 0, limitBytes: 1 });
  });
});

describe('shotsByStory', () => {
  it('groups shot names by story id, sorted, and ignores other files', () => {
    const byStory = shotsByStory([
      file('home-002-2.webp'),
      file('manifest.json'),
      file('home-002-1.webp'),
      file('card-001-1.png'),
    ]);
    assert.deepEqual(
      [...byStory],
      [
        ['card-001', ['card-001-1.png']],
        ['home-002', ['home-002-1.webp', 'home-002-2.webp']],
      ],
    );
  });
});

describe('parseNoShots', () => {
  it('reads the stories map', () => {
    const noShots = parseNoShots(
      '{"formatVersion":1,"stories":{"card-001":{"kind":"failed","reason":"No card"}}}',
    );
    assert.deepEqual([...noShots], [['card-001', { kind: 'failed', reason: 'No card' }]]);
  });

  it('fails loudly on a file of another shape', () => {
    assert.throws(() => parseNoShots('{}'), isSource);
    assert.throws(() => parseNoShots('{"stories":null}'), isSource);
    assert.throws(() => parseNoShots('{"stories":{"a-1":{"kind":"none"}}}'), isSource);
    assert.throws(() => parseNoShots('{"stories":{"a-1":{"reason":"x"}}}'), isSource);
  });
});
